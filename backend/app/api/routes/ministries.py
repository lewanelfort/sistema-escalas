from typing import List

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db, require_admin, role_value
from app.models import Ministry, User
from app.schemas.schemas import MinistryCreate, MinistryOut, MinistryUpdate

router = APIRouter(prefix="/api/ministries", tags=["ministries"])


def _get_ministry_or_404(db: Session, ministry_id: int) -> Ministry:
    ministry = db.query(Ministry).filter(Ministry.id == ministry_id).first()
    if ministry is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ministério não encontrado.")
    return ministry


@router.get("", response_model=List[MinistryOut])
def list_ministries(
    include_inactive: bool = Query(False),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Ativos para todo mundo; catálogo completo (com inativos) só admin."""
    query = db.query(Ministry)
    if not (include_inactive and role_value(current_user) == "ADMIN"):
        query = query.filter(Ministry.is_active.is_(True))
    return query.order_by(Ministry.is_coordinator.desc(), Ministry.name).all()


@router.get("/{ministry_id}", response_model=MinistryOut)
def get_ministry(
    ministry_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    return _get_ministry_or_404(db, ministry_id)


@router.post("", response_model=MinistryOut, status_code=status.HTTP_201_CREATED)
def create_ministry(
    payload: MinistryCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    ministry = Ministry(**payload.model_dump())
    if not ministry.color_hex:
        ministry.color_hex = "#6B7280"
    db.add(ministry)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Já existe um ministério com esse nome.",
        )
    db.refresh(ministry)
    return ministry


@router.put("/{ministry_id}", response_model=MinistryOut)
def update_ministry(
    ministry_id: int,
    payload: MinistryUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    ministry = _get_ministry_or_404(db, ministry_id)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(ministry, field, value)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Já existe um ministério com esse nome.",
        )
    db.refresh(ministry)
    return ministry


@router.delete("/{ministry_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_ministry(
    ministry_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    ministry = _get_ministry_or_404(db, ministry_id)
    db.delete(ministry)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
