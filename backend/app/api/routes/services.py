import calendar
from datetime import date
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_admin, require_president_or_admin, role_value
from app.models import Assignment, Ministry, ServiceEvent, User, Volunteer
from app.schemas.schemas import (
    ServiceEventBatchCreate,
    ServiceEventBatchOut,
    ServiceEventCreate,
    ServiceEventOut,
    ServiceEventUpdate,
)

router = APIRouter(prefix="/api/services", tags=["services"])


def _get_service_or_404(db: Session, service_id: int) -> ServiceEvent:
    service = db.query(ServiceEvent).filter(ServiceEvent.id == service_id).first()
    if service is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Culto não encontrado.")
    return service


def _validate_times(start_time, end_time) -> None:
    if start_time is not None and end_time is not None and end_time <= start_time:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="O horário de término deve ser posterior ao horário de início.",
        )


@router.get("", response_model=List[ServiceEventOut])
def list_services(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_president_or_admin),
):
    if role_value(current_user) == "PRESIDENT":
        ministry = (
            db.query(Ministry).filter(Ministry.id == current_user.ministry_id).first()
            if current_user.ministry_id is not None
            else None
        )
        if ministry is None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Presidente sem ministério vinculado não acessa os cultos.",
            )
        if not ministry.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Seu ministério está inativo. Peça ao administrador para ativá-lo.",
            )
    return db.query(ServiceEvent).order_by(ServiceEvent.service_date, ServiceEvent.start_time).all()


@router.post("", response_model=ServiceEventOut, status_code=status.HTTP_201_CREATED)
def create_service(
    payload: ServiceEventCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    _validate_times(payload.start_time, payload.end_time)
    service = ServiceEvent(**payload.model_dump())
    db.add(service)
    db.commit()
    db.refresh(service)
    return service


@router.post("/batch", response_model=ServiceEventBatchOut)
def create_services_batch(
    payload: ServiceEventBatchCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    """Gera os cultos recorrentes de um mês (ex.: sábados 08:30).

    Idempotente: culto com mesmo título (sem diferenciar maiúsculas),
    data e horário de início já existente é pulado e reportado —
    repetir a geração não duplica nada.
    """
    _validate_times(payload.start_time, payload.end_time)
    title = payload.title.strip()
    _, last_day = calendar.monthrange(payload.year, payload.month)
    dates = [
        date(payload.year, payload.month, day)
        for day in range(1, last_day + 1)
        if date(payload.year, payload.month, day).weekday() in payload.weekdays
    ]
    existing = {
        row[0]
        for row in db.query(ServiceEvent.service_date)
        .filter(
            func.lower(ServiceEvent.title) == title.lower(),
            ServiceEvent.service_date.in_(dates),
            ServiceEvent.start_time == payload.start_time,
        )
        .all()
    }
    created: list[ServiceEvent] = []
    skipped: list[date] = []
    for service_date in dates:
        if service_date in existing:
            skipped.append(service_date)
            continue
        service = ServiceEvent(
            title=title,
            service_date=service_date,
            start_time=payload.start_time,
            end_time=payload.end_time,
            notes=(payload.notes or "").strip() or None,
        )
        db.add(service)
        created.append(service)
    db.commit()
    for service in created:
        db.refresh(service)
    return ServiceEventBatchOut(
        created=[ServiceEventOut.model_validate(s) for s in created],
        skipped_dates=skipped,
        created_count=len(created),
        skipped_count=len(skipped),
    )


@router.put("/{service_id}", response_model=ServiceEventOut)
def update_service(
    service_id: int,
    payload: ServiceEventUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    service = _get_service_or_404(db, service_id)
    data = payload.model_dump(exclude_unset=True)
    _validate_times(data.get("start_time", service.start_time), data.get("end_time", service.end_time))
    if "service_date" in data and data["service_date"] is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="A data do culto é obrigatória."
        )
    if data.get("service_date") is not None and data["service_date"] != service.service_date:
        # Mesma trava da criação, para a soma não correr com ela.
        volunteer_ids = [
            row[0]
            for row in db.query(Assignment.volunteer_id)
            .filter(Assignment.service_id == service.id)
            .distinct()
            .all()
        ]
        if volunteer_ids:
            db.query(Volunteer).filter(Volunteer.id.in_(volunteer_ids)).order_by(
                Volunteer.id
            ).with_for_update().all()
        moving = (
            db.query(Assignment.volunteer_id, func.sum(Assignment.points))
            .filter(Assignment.service_id == service.id)
            .group_by(Assignment.volunteer_id)
            .all()
        )
        for volunteer_id, points in moving:
            already = int(
                db.query(func.coalesce(func.sum(Assignment.points), 0))
                .join(ServiceEvent, ServiceEvent.id == Assignment.service_id)
                .filter(
                    Assignment.volunteer_id == volunteer_id,
                    Assignment.service_id != service.id,
                    ServiceEvent.service_date == data["service_date"],
                )
                .scalar()
                or 0
            )
            if already + int(points or 0) > 3:
                db.rollback()
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=(
                        "Mover o culto para essa data passaria do limite de "
                        "3 pontos no dia para um voluntário já escalado nele."
                    ),
                )
    for field, value in data.items():
        setattr(service, field, value)
    db.commit()
    db.refresh(service)
    return service


@router.delete("/{service_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_service(
    service_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    service = _get_service_or_404(db, service_id)
    db.delete(service)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
