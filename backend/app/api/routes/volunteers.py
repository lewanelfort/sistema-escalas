from datetime import date
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_admin, require_president_or_admin
from app.models import Assignment, ServiceEvent, User, Volunteer
from app.schemas.schemas import DailyPointsOut, VolunteerCreate, VolunteerOut, VolunteerUpdate

router = APIRouter(prefix="/api/volunteers", tags=["volunteers"])


def _get_volunteer_or_404(db: Session, volunteer_id: int) -> Volunteer:
    volunteer = db.query(Volunteer).filter(Volunteer.id == volunteer_id).first()
    if volunteer is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Voluntário não encontrado.")
    return volunteer


def points_on_date(db: Session, volunteer_id: int, target_date: date) -> int:
    """Soma os pontos do voluntário em todos os ministérios no dia informado."""
    total = (
        db.query(func.coalesce(func.sum(Assignment.points), 0))
        .join(ServiceEvent, ServiceEvent.id == Assignment.service_id)
        .filter(Assignment.volunteer_id == volunteer_id, ServiceEvent.service_date == target_date)
        .scalar()
    )
    return int(total or 0)


@router.get("", response_model=List[VolunteerOut])
def list_volunteers(
    search: Optional[str] = Query(None, description="Busca parcial pelo nome completo"),
    date_filter: Optional[date] = Query(None, alias="date", description="Inclui pontos acumulados nesta data (YYYY-MM-DD)"),
    db: Session = Depends(get_db),
    _: User = Depends(require_president_or_admin),
):
    query = db.query(Volunteer)
    if search:
        query = query.filter(Volunteer.full_name.ilike(f"%{search}%"))
    volunteers = query.order_by(Volunteer.full_name).all()

    results: List[VolunteerOut] = []
    for volunteer in volunteers:
        out = VolunteerOut.model_validate(volunteer)
        if date_filter is not None:
            out.points_on_date = points_on_date(db, volunteer.id, date_filter)
        results.append(out)
    return results


@router.get("/daily-points", response_model=List[DailyPointsOut])
def daily_points(
    date_filter: date = Query(..., alias="date", description="Data no formato YYYY-MM-DD"),
    db: Session = Depends(get_db),
    _: User = Depends(require_president_or_admin),
):
    rows = (
        db.query(
            Volunteer.id,
            Volunteer.full_name,
            func.coalesce(func.sum(Assignment.points), 0),
        )
        .outerjoin(Assignment, Assignment.volunteer_id == Volunteer.id)
        .outerjoin(ServiceEvent, ServiceEvent.id == Assignment.service_id)
        .filter((ServiceEvent.service_date == date_filter) | (ServiceEvent.id.is_(None)))
        .group_by(Volunteer.id, Volunteer.full_name)
        .order_by(Volunteer.full_name)
        .all()
    )
    return [
        DailyPointsOut(volunteer_id=vid, full_name=name, total_points=int(total or 0))
        for vid, name, total in rows
    ]


@router.get("/{volunteer_id}", response_model=VolunteerOut)
def get_volunteer(
    volunteer_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    return _get_volunteer_or_404(db, volunteer_id)


@router.post("", response_model=VolunteerOut, status_code=status.HTTP_201_CREATED)
def create_volunteer(
    payload: VolunteerCreate,
    db: Session = Depends(get_db),
    # Presidente também cadastra (tela "Cadastrar novo" da presidência);
    # o vínculo ao ministério continua restrito ao próprio ministério.
    _: User = Depends(require_president_or_admin),
):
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
