from typing import List

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db, require_admin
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
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    return db.query(Ministry).order_by(Ministry.name).all()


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
    db.add(ministry)
    db.commit()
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
    db.commit()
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
