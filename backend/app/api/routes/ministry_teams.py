from typing import List

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import can_manage_ministry, get_current_user, get_db
from app.models import Ministry, MinistryVolunteer, User, Volunteer
from app.schemas.schemas import MinistryVolunteerOut

router = APIRouter(prefix="/api/ministries", tags=["ministry-teams"])


def _check_ministry_access(db: Session, current_user: User, ministry_id: int) -> None:
    """Admin e coordenador (Escola Sabatina): qualquer ministério.
    Presidente comum: apenas o seu próprio (silo)."""
    if can_manage_ministry(db, current_user, ministry_id):
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Você só pode gerenciar voluntários do seu próprio ministério.",
    )


def _ensure_ministry_exists(db: Session, ministry_id: int) -> None:
    if db.query(Ministry).filter(Ministry.id == ministry_id).first() is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ministério não encontrado.")


@router.get("/{ministry_id}/volunteers", response_model=List[MinistryVolunteerOut])
def list_ministry_volunteers(
    ministry_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _check_ministry_access(db, current_user, ministry_id)
    _ensure_ministry_exists(db, ministry_id)
    return (
        db.query(MinistryVolunteer)
        .join(Volunteer, Volunteer.id == MinistryVolunteer.volunteer_id)
        .filter(MinistryVolunteer.ministry_id == ministry_id)
        .order_by(Volunteer.full_name)
        .all()
    )


@router.post(
    "/{ministry_id}/volunteers/{volunteer_id}",
    response_model=MinistryVolunteerOut,
    status_code=status.HTTP_201_CREATED,
)
def link_volunteer(
    ministry_id: int,
    volunteer_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _check_ministry_access(db, current_user, ministry_id)
    _ensure_ministry_exists(db, ministry_id)
    if db.query(Volunteer).filter(Volunteer.id == volunteer_id).first() is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Voluntário não encontrado no diretório.")

    existing = (
        db.query(MinistryVolunteer)
        .filter(MinistryVolunteer.ministry_id == ministry_id, MinistryVolunteer.volunteer_id == volunteer_id)
        .first()
    )
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Voluntário já vinculado a este ministério.")

    link = MinistryVolunteer(ministry_id=ministry_id, volunteer_id=volunteer_id)
    db.add(link)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Voluntário já vinculado a este ministério.")
    db.refresh(link)
    return link


@router.delete("/{ministry_id}/volunteers/{volunteer_id}", status_code=status.HTTP_204_NO_CONTENT)
def unlink_volunteer(
    ministry_id: int,
    volunteer_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _check_ministry_access(db, current_user, ministry_id)
    link = (
        db.query(MinistryVolunteer)
        .filter(MinistryVolunteer.ministry_id == ministry_id, MinistryVolunteer.volunteer_id == volunteer_id)
        .first()
    )
    if link is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vínculo não encontrado.")
    db.delete(link)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
