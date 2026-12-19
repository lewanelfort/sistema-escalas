from datetime import date
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.deps import (
    get_db,
    is_coordinator_president,
    require_admin,
    require_president_or_admin,
    role_value,
)
from app.models import Assignment, Ministry, MinistryVolunteer, ServiceEvent, User, Volunteer
from app.schemas.schemas import DailyPointsOut, VolunteerCreate, VolunteerOut, VolunteerUpdate

router = APIRouter(prefix="/api/volunteers", tags=["volunteers"])


def _get_volunteer_or_404(db: Session, volunteer_id: int) -> Volunteer:
    volunteer = db.query(Volunteer).filter(Volunteer.id == volunteer_id).first()
    if volunteer is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Voluntário não encontrado.")
    return volunteer


def _check_president_ministry(db: Session, current_user: User) -> None:
    # Diretório tem telefone; órfão e inativo ficam fora.
    if role_value(current_user) != "PRESIDENT":
        return
    ministry = (
        db.query(Ministry).filter(Ministry.id == current_user.ministry_id).first()
        if current_user.ministry_id is not None
        else None
    )
    if ministry is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Presidente sem ministério vinculado não acessa os voluntários.",
        )
    if not ministry.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Seu ministério está inativo. Peça ao administrador para ativá-lo.",
        )


@router.get("", response_model=List[VolunteerOut])
def list_volunteers(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_president_or_admin),
):
    _check_president_ministry(db, current_user)
    return db.query(Volunteer).order_by(Volunteer.full_name).all()


@router.get("/daily-points", response_model=List[DailyPointsOut])
def daily_points(
    date_filter: date = Query(..., alias="date", description="Data no formato YYYY-MM-DD"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_president_or_admin),
):
    _check_president_ministry(db, current_user)
    # Total soma todos: o limite de 3 é do dia, não do ministério.
    volunteers_query = db.query(Volunteer)
    if role_value(current_user) != "ADMIN" and not is_coordinator_president(
        db, current_user
    ):
        volunteers_query = volunteers_query.join(
            MinistryVolunteer, MinistryVolunteer.volunteer_id == Volunteer.id
        ).filter(MinistryVolunteer.ministry_id == current_user.ministry_id)
    volunteers = volunteers_query.order_by(Volunteer.full_name).all()
    # Soma separada para quem só tem outra data aparecer com 0.
    totals = {
        volunteer_id: int(total or 0)
        for volunteer_id, total in db.query(
            Assignment.volunteer_id, func.coalesce(func.sum(Assignment.points), 0)
        )
        .join(ServiceEvent, ServiceEvent.id == Assignment.service_id)
        .filter(ServiceEvent.service_date == date_filter)
        .group_by(Assignment.volunteer_id)
        .all()
    }
    return [
        DailyPointsOut(
            volunteer_id=volunteer.id,
            full_name=volunteer.full_name,
            total_points=totals.get(volunteer.id, 0),
        )
        for volunteer in volunteers
    ]


@router.post("", response_model=VolunteerOut, status_code=status.HTTP_201_CREATED)
def create_volunteer(
    payload: VolunteerCreate,
    db: Session = Depends(get_db),
    # Presidente também cadastra (tela "Cadastrar novo" da presidência);
    # o vínculo ao ministério continua restrito ao próprio ministério.
    current_user: User = Depends(require_president_or_admin),
):
    _check_president_ministry(db, current_user)
    volunteer = Volunteer(**payload.model_dump())
    db.add(volunteer)
    db.commit()
    db.refresh(volunteer)
    return volunteer


@router.put("/{volunteer_id}", response_model=VolunteerOut)
def update_volunteer(
    volunteer_id: int,
    payload: VolunteerUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    volunteer = _get_volunteer_or_404(db, volunteer_id)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(volunteer, field, value)
    db.commit()
    db.refresh(volunteer)
    return volunteer


@router.delete("/{volunteer_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_volunteer(
    volunteer_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    volunteer = _get_volunteer_or_404(db, volunteer_id)
    db.delete(volunteer)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
