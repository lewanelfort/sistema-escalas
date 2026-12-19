from typing import Generator

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import SessionLocal
from app.core.security import InvalidTokenError, decode_access_token
from app.models import User

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def role_value(user: User) -> str:
    """Retorna o papel do usuário como string (funciona com Enum ou str)."""
    return getattr(user.role, "value", user.role)


def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> User:
    credentials_error = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Credenciais inválidas ou token expirado.",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = decode_access_token(token)
        user_id = int(payload["sub"])
    except (InvalidTokenError, KeyError, TypeError, ValueError):
        raise credentials_error

    user = db.query(User).filter(User.id == user_id).first()
    if user is None or not user.is_active or getattr(user, "status", "APPROVED") != "APPROVED":
        raise credentials_error
    return user


def require_admin(current_user: User = Depends(get_current_user)) -> User:
    if role_value(current_user) != "ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Acesso restrito a administradores.",
        )
    return current_user


def require_president_or_admin(current_user: User = Depends(get_current_user)) -> User:
    if role_value(current_user) not in ("ADMIN", "PRESIDENT"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Acesso restrito a administradores e presidentes de ministério.",
        )
    # Sem ministério não há silo; filtrar por None abriria a lista toda.
    if role_value(current_user) == "PRESIDENT" and current_user.ministry_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Presidente sem ministério vinculado. Fale com o administrador.",
        )
    return current_user


def is_coordinator_president(db: Session, user: User) -> bool:
    """Presidente de ministério coordenador (Escola Sabatina)."""
    if role_value(user) != "PRESIDENT" or user.ministry_id is None:
        return False
    from app.models import Ministry

    ministry = db.query(Ministry).filter(Ministry.id == user.ministry_id).first()
    return bool(ministry and ministry.is_coordinator and ministry.is_active)


def can_manage_ministry(db: Session, user: User, ministry_id: int) -> bool:
    """Admin tudo; coordenador qualquer ministério; presidente só o seu."""
    role = role_value(user)
    if role == "ADMIN":
        return True
    if role != "PRESIDENT":
        return False
    if user.ministry_id == ministry_id:
        return True
    return is_coordinator_president(db, user)


def require_coordinator_or_admin(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    """Programa da Escola Sabatina: só admin e presidente coordenador."""
    if role_value(current_user) == "ADMIN":
        return current_user
    if is_coordinator_president(db, current_user):
        return current_user
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Só o administrador e o presidente da Escola Sabatina montam o programa.",
    )
