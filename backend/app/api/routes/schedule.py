from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import exists
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db
from app.models import Assignment, Ministry, ProgramPart, ServiceEvent, User, Volunteer
from app.api.routes.program_parts import to_out as program_part_out
from app.schemas.schemas import ScheduleEventOut, ScheduleItemOut, ScheduleOut

router = APIRouter(prefix="/api/schedule", tags=["schedule"])


@router.get("/general", response_model=ScheduleOut)
def general_schedule(
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    ministry_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    query = (
        db.query(Assignment, ServiceEvent, Ministry, Volunteer)
        .join(ServiceEvent, ServiceEvent.id == Assignment.service_id)
        .join(Ministry, Ministry.id == Assignment.ministry_id)
        .join(Volunteer, Volunteer.id == Assignment.volunteer_id)
        # Ministério inativo some da escala pública.
        .filter(Ministry.is_active.is_(True))
    )
    if start_date is not None:
        query = query.filter(ServiceEvent.service_date >= start_date)
    if end_date is not None:
        query = query.filter(ServiceEvent.service_date <= end_date)
    if ministry_id is not None:
        query = query.filter(Assignment.ministry_id == ministry_id)

    rows = query.order_by(
        ServiceEvent.service_date,
        ServiceEvent.start_time,
        Ministry.name,
        Assignment.id,
    ).all()

    items = [
        ScheduleItemOut(
            assignment_id=a.id,
            service_id=s.id,
            service_title=s.title,
            service_date=s.service_date,
            start_time=s.start_time,
            end_time=s.end_time,
            ministry_id=m.id,
            ministry_name=m.name,
            ministry_color_hex=m.color_hex,
            volunteer_id=v.id,
            volunteer_name=v.full_name,
            role_name=a.role_name,
            points=a.points,
        )
        for a, s, m, v in rows
    ]

    # Cultos do período, incluindo os que ainda não têm ninguém escalado,
    # para os buracos do mês ficarem visíveis no calendário e no detalhe.
    # Com filtro de ministério, entram os cultos com escala daquele
    # ministério e também os totalmente vazios (buraco para todo mundo);
    # culto só com outros ministérios fica fora, como já acontecia.
    has_any_assignment = exists().where(Assignment.service_id == ServiceEvent.id)
    events_query = db.query(ServiceEvent, has_any_assignment.label("has_assignments"))
    if start_date is not None:
        events_query = events_query.filter(ServiceEvent.service_date >= start_date)
    if end_date is not None:
        events_query = events_query.filter(ServiceEvent.service_date <= end_date)
    if ministry_id is not None:
        has_ministry_assignment = exists().where(
            Assignment.service_id == ServiceEvent.id,
            Assignment.ministry_id == ministry_id,
        )
        events_query = events_query.filter(~has_any_assignment | has_ministry_assignment)

    event_rows = events_query.order_by(
        ServiceEvent.service_date,
        ServiceEvent.start_time,
        ServiceEvent.id,
    ).all()

    events = [
        ScheduleEventOut(
            service_id=s.id,
            service_title=s.title,
            service_date=s.service_date,
            start_time=s.start_time,
            end_time=s.end_time,
            has_assignments=bool(has_assignments),
        )
        for s, has_assignments in event_rows
    ]
    # Programa da Escola Sabatina dos eventos do período.
    parts_query = (
        db.query(ProgramPart)
        .join(ServiceEvent, ServiceEvent.id == ProgramPart.service_id)
    )
    if start_date is not None:
        parts_query = parts_query.filter(ServiceEvent.service_date >= start_date)
    if end_date is not None:
        parts_query = parts_query.filter(ServiceEvent.service_date <= end_date)
    part_rows = parts_query.order_by(
        ServiceEvent.service_date,
        ServiceEvent.start_time,
        ProgramPart.sort_order,
        ProgramPart.id,
    ).all()
    program_parts = [program_part_out(db, part) for part in part_rows]
    return ScheduleOut(items=items, events=events, program_parts=program_parts)
