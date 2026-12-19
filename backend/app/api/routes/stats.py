import calendar
from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_admin
from app.models import Assignment, Ministry, ServiceEvent, User, UserRole, UserStatus, Volunteer
from app.schemas.schemas import MonthlyStatsOut

router = APIRouter(prefix="/api/admin", tags=["admin"])


@router.get("/monthly-stats", response_model=MonthlyStatsOut)
def monthly_stats(
    year: int | None = Query(default=None, ge=2000, le=2100),
    month: int | None = Query(default=None, ge=1, le=12),
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    """Contagens agregadas do mês para o registro mensal de uso.

    Sem ano/mês, usa o mês anterior: é o mês fechado que o lembrete
    mensal pede. Ministérios, voluntários e presidentes são o retrato
    atual; cultos e escalações são do mês escolhido.
    """
    if year is None or month is None:
        today = date.today()
        # Janeiro volta para dezembro do ano anterior.
        month = today.month - 1 or 12
        year = today.year - (1 if today.month == 1 else 0)

    first = date(year, month, 1)
    last = date(year, month, calendar.monthrange(year, month)[1])
    in_month = ServiceEvent.service_date.between(first, last)

    return MonthlyStatsOut(
        year=year,
        month=month,
        active_ministries=db.query(func.count(Ministry.id))
        .filter(Ministry.is_active.is_(True))
        .scalar(),
        volunteers=db.query(func.count(Volunteer.id)).scalar(),
        services=db.query(func.count(ServiceEvent.id)).filter(in_month).scalar(),
        services_with_assignments=db.query(func.count(func.distinct(ServiceEvent.id)))
        .join(Assignment, Assignment.service_id == ServiceEvent.id)
        .filter(in_month)
        .scalar(),
        assignments=db.query(func.count(Assignment.id))
        .join(ServiceEvent, Assignment.service_id == ServiceEvent.id)
        .filter(in_month)
        .scalar(),
        approved_presidents=db.query(func.count(User.id))
        .filter(
            User.role == UserRole.PRESIDENT,
            User.status == UserStatus.APPROVED.value,
            User.is_active.is_(True),
        )
        .scalar(),
    )
