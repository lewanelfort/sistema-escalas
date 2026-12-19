from typing import List

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_admin, role_value
from app.core.security import hash_password
from app.models import Assignment, Ministry, ProgramPart, User, UserRole, UserStatus
from app.schemas.schemas import ApproveUserRequest, UserCreate, UserOut, UserUpdate

router = APIRouter(prefix="/api/users", tags=["users"])


def _get_user_or_404(db: Session, user_id: int) -> User:
    user = db.query(User).filter(User.id == user_id).first()
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Usuário não encontrado.")
    return user


def _validate_ministry_link(db: Session, role: str, ministry_id):
    """Presidente precisa estar vinculado a um ministério existente; demais papéis não."""
    if role == "PRESIDENT":
        if ministry_id is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Presidentes devem estar vinculados a um ministério (ministry_id).",
            )
        if db.query(Ministry).filter(Ministry.id == ministry_id).first() is None:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Ministério informado não existe.")


@router.get("", response_model=List[UserOut])
def list_users(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    return db.query(User).order_by(User.name).all()


@router.post("", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_user(payload: UserCreate, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    _validate_ministry_link(db, payload.role, payload.ministry_id)
    # Conta antiga pode ter maiúsculas; o unique do banco não pega isso.
    if db.query(User).filter(func.lower(User.email) == payload.email).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="E-mail já cadastrado.")
    user = User(
        name=payload.name,
        email=payload.email,
        hashed_password=hash_password(payload.password),
        role=payload.role,
        ministry_id=payload.ministry_id if payload.role == "PRESIDENT" else None,
        is_active=payload.is_active,
        status=UserStatus.APPROVED.value,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="E-mail já cadastrado.")
    db.refresh(user)
    return user


@router.put("/{user_id}", response_model=UserOut)
def update_user(
    user_id: int,
    payload: UserUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    user = _get_user_or_404(db, user_id)
    data = payload.model_dump(exclude_unset=True)

    new_role = data.get("role", user.role)
    new_ministry = data.get("ministry_id", user.ministry_id)
    _validate_ministry_link(db, new_role, new_ministry)

    # Sem admin ativo ninguém aprova acesso nem corrige papel.
    if (
        role_value(user) == "ADMIN"
        and user.is_active
        and user.status == UserStatus.APPROVED.value
        and (str(getattr(new_role, "value", new_role)) != "ADMIN" or data.get("is_active") is False)
        and db.query(User)
        .filter(
            User.role == UserRole.ADMIN,
            User.is_active.is_(True),
            User.status == UserStatus.APPROVED.value,
            User.id != user.id,
        )
        .first()
        is None
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Este é o único administrador ativo. Promova outro "
                "administrador antes de rebaixar ou desativar este."
            ),
        )

    if "email" in data and db.query(User).filter(func.lower(User.email) == data["email"], User.id != user.id).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="E-mail já cadastrado.")
    if "password" in data:
        user.hashed_password = hash_password(data.pop("password"))
    for field, value in data.items():
        setattr(user, field, value)
    if new_role != "PRESIDENT":
        user.ministry_id = None

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="E-mail já cadastrado.")
    db.refresh(user)
    return user


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(user_id: int, db: Session = Depends(get_db), current_user: User = Depends(require_admin)):
    if user_id == current_user.id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Você não pode excluir a própria conta.")
    user = _get_user_or_404(db, user_id)
    # created_by é RESTRICT; sem esta checagem a exclusão vira 500.
    created = (
        db.query(Assignment).filter(Assignment.created_by == user_id).first()
        or db.query(ProgramPart).filter(ProgramPart.created_by == user_id).first()
    )
    if created is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Este usuário já criou escala ou programa e não pode ser "
                "excluído. Desative a conta para manter o histórico."
            ),
        )
    db.delete(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Este usuário tem registros vinculados e não pode ser "
                "excluído. Desative a conta para manter o histórico."
            ),
        )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{user_id}/approve", response_model=UserOut)
def approve_user(
    user_id: int,
    payload: ApproveUserRequest,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    """Aprova pedido de acesso (Google), definindo papel e ministério."""
    user = _get_user_or_404(db, user_id)
    if user.status == UserStatus.APPROVED.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Este usuário já está aprovado.",
        )
    _validate_ministry_link(db, payload.role, payload.ministry_id)
    user.role = payload.role
    user.ministry_id = payload.ministry_id if payload.role == "PRESIDENT" else None
    user.status = UserStatus.APPROVED.value
    user.is_active = True
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@router.post("/{user_id}/reject", response_model=UserOut)
def reject_user(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    """Recusa pedido de acesso pendente. Não mexe em usuário já aprovado."""
    if user_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Você não pode recusar a própria conta.",
        )
    user = _get_user_or_404(db, user_id)
    if user.status == UserStatus.APPROVED.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Usuário já aprovado: desative ou exclua em vez de recusar.",
        )
    user.status = UserStatus.REJECTED.value
    db.add(user)
    db.commit()
    db.refresh(user)
    return user
