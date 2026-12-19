from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db
from app.core import rate_limit
from app.core.config import settings
from app.core.google_auth import GoogleTokenError, verify_google_access_token
from app.core.security import (
    create_access_token,
    hash_password,
    verify_password,
    verify_password_dummy,
)
from app.models import User, UserRole, UserStatus
from app.schemas.schemas import (
    AuthConfigOut,
    ChangePasswordRequest,
    GoogleAuthOut,
    GoogleLoginRequest,
    LoginRequest,
    TokenOut,
    UserOut,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])

PENDING_DETAIL = (
    "Pedido enviado! Aguarde o administrador aprovar seu acesso. "
    "Depois da aprovação, entre de novo com o Google."
)
REJECTED_DETAIL = (
    "Seu pedido de acesso foi recusado. Fale com o administrador da igreja."
)
# Resposta única para e-mail inexistente, senha errada e conta só-Google:
# distinguir os casos entregaria quais e-mails têm conta (enumeração).
INVALID_LOGIN_DETAIL = "E-mail ou senha incorretos."
RATE_LIMIT_DETAIL = (
    "Muitas tentativas de login. Aguarde alguns minutos e tente de novo."
)


def _enforce_rate_limit(
    key: str, max_failures: int = rate_limit.MAX_FAILURES
) -> None:
    wait = rate_limit.retry_after(key, max_failures)
    if wait is not None:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=RATE_LIMIT_DETAIL,
            headers={"Retry-After": str(wait)},
        )


def _token_out(user: User) -> TokenOut:
    token = create_access_token(
        subject=str(user.id), role=getattr(user.role, "value", user.role)
    )
    return TokenOut(access_token=token, user=UserOut.model_validate(user))


def _check_can_enter(user: User) -> None:
    if getattr(user, "status", UserStatus.APPROVED.value) == UserStatus.PENDING.value:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=PENDING_DETAIL)
    if getattr(user, "status", UserStatus.APPROVED.value) == UserStatus.REJECTED.value:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=REJECTED_DETAIL)
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Usuário inativo."
        )


@router.get("/config", response_model=AuthConfigOut)
def auth_config():
    """Config pública de login: o front só mostra o botão Google se houver ID."""
    return AuthConfigOut(google_client_id=settings.GOOGLE_CLIENT_ID or None)


@router.post("/login", response_model=TokenOut)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    # Busca em minúsculas dos dois lados pega conta antiga com caixa alta.
    email = payload.email.strip().lower()
    ip = rate_limit.client_ip(request)
    key = f"login:{ip}:{email}"
    ip_key = f"login-ip:{ip}"
    _enforce_rate_limit(key)
    _enforce_rate_limit(ip_key, rate_limit.MAX_IP_FAILURES)
    user = (
        db.query(User)
        .filter(func.lower(User.email) == email)
        .order_by(User.id)
        .first()
    )
    if user is None or not user.hashed_password:
        # Mesmo custo de uma verificação real, para o tempo de resposta
        # não entregar se o e-mail existe ou se a conta é só-Google.
        verify_password_dummy(payload.password)
        rate_limit.record_failure(key)
        rate_limit.record_failure(ip_key)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=INVALID_LOGIN_DETAIL,
        )
    if not verify_password(payload.password, user.hashed_password):
        rate_limit.record_failure(key)
        rate_limit.record_failure(ip_key)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=INVALID_LOGIN_DETAIL,
        )
    # Sucesso não limpa o teto por IP, senão pulverizar volta a caber.
    rate_limit.reset(key)
    _check_can_enter(user)
    return _token_out(user)


@router.post("/google", response_model=GoogleAuthOut)
def google_login(
    payload: GoogleLoginRequest, request: Request, db: Session = Depends(get_db)
):
    """Login com Google: conhecido/aprovado entra; novo fica pendente.

    E-mail verificado igual ao de usuário existente vincula a conta Google
    e entra direto (se aprovada). Pendente nunca recebe token.
    """
    if not settings.GOOGLE_CLIENT_ID:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Login com Google ainda não foi configurado.",
        )
    # Sem e-mail antes de validar o token: o limite aqui é só por IP e
    # conta apenas tokens inválidos (pendente/aprovado não é falha).
    key = f"google:{rate_limit.client_ip(request)}"
    _enforce_rate_limit(key)
    try:
        claims = verify_google_access_token(
            payload.access_token, settings.GOOGLE_CLIENT_ID
        )
    except GoogleTokenError as exc:
        rate_limit.record_failure(key)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Não foi possível validar sua conta Google. Tente de novo.",
        ) from exc
    # Sucesso não zera falha de token, senão o IP se limpa sozinho.

    google_sub = str(claims["sub"])
    email = str(claims["email"]).strip().lower()
    if len(email) > 255:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Não foi possível validar sua conta Google. Tente de novo.",
        )
    name = (claims.get("name") or email.split("@")[0]).strip()[:120]

    user = db.query(User).filter(User.google_sub == google_sub).first()
    if user is None:
        # Vincula a usuário já cadastrado com o mesmo e-mail verificado.
        user = (
            db.query(User)
            .filter(func.lower(User.email) == email)
            .order_by(User.id)
            .first()
        )
        if user is not None:
            if user.google_sub and user.google_sub != google_sub:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Este e-mail já está vinculado a outra conta Google.",
                )
            user.google_sub = google_sub
            db.add(user)
            db.commit()
            db.refresh(user)

    if user is None:
        # Conta nova: nasce pendente, sem papel de acesso nem ministério.
        user = User(
            name=name,
            email=email,
            hashed_password=None,
            google_sub=google_sub,
            role=UserRole.VOLUNTEER,
            ministry_id=None,
            is_active=True,
            status=UserStatus.PENDING.value,
        )
        db.add(user)
        try:
            db.commit()
        except IntegrityError:
            # Tentativa repetida/simultânea: reaproveita o pedido existente.
            db.rollback()
            user = db.query(User).filter(User.google_sub == google_sub).first()
            if user is None:
                user = (
                    db.query(User)
                    .filter(func.lower(User.email) == email)
                    .order_by(User.id)
                    .first()
                )
            if user is None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Não foi possível registrar o pedido. Tente de novo.",
                )
        else:
            db.refresh(user)

    if user.status == UserStatus.PENDING.value:
        return GoogleAuthOut(status="pending", detail=PENDING_DETAIL)
    if user.status == UserStatus.REJECTED.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail=REJECTED_DETAIL
        )
    _check_can_enter(user)
    token = _token_out(user)
    return GoogleAuthOut(
        status="approved", access_token=token.access_token, user=token.user
    )


@router.get("/me", response_model=UserOut)
def me(current_user: User = Depends(get_current_user)):
    return current_user


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Troca a senha do próprio usuário (admin ou presidente)."""
    # Token roubado não pode testar a senha atual sem limite.
    key = f"change-password:{current_user.id}:{rate_limit.client_ip(request)}"
    _enforce_rate_limit(key)
    if not current_user.hashed_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Sua conta entra com o Google e não tem senha para trocar.",
        )
    if not verify_password(payload.current_password, current_user.hashed_password):
        rate_limit.record_failure(key)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A senha atual está incorreta.",
        )
    if payload.new_password == payload.current_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A nova senha precisa ser diferente da atual.",
        )
    current_user.hashed_password = hash_password(payload.new_password)
    db.add(current_user)
    db.commit()
    rate_limit.reset(key)
    return {"detail": "Senha alterada com sucesso."}
