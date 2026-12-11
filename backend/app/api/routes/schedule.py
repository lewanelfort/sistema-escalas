from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db
from app.models import Assignment, Ministry, ServiceEvent, User, Volunteer
from app.schemas.schemas import ScheduleItemOut, ScheduleOut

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
    return ScheduleOut(items=items)
