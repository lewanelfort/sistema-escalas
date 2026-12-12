import calendar
from datetime import date
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db, require_president_or_admin
from app.models import ServiceEvent, User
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
def list_services(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    return db.query(ServiceEvent).order_by(ServiceEvent.service_date, ServiceEvent.start_time).all()


@router.get("/{service_id}", response_model=ServiceEventOut)
def get_service(service_id: int, db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    return _get_service_or_404(db, service_id)


@router.post("", response_model=ServiceEventOut, status_code=status.HTTP_201_CREATED)
def create_service(
    payload: ServiceEventCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_president_or_admin),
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
    _: User = Depends(require_president_or_admin),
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
    _: User = Depends(require_president_or_admin),
):
    service = _get_service_or_404(db, service_id)
    data = payload.model_dump(exclude_unset=True)
    _validate_times(data.get("start_time", service.start_time), data.get("end_time", service.end_time))
    for field, value in data.items():
        setattr(service, field, value)
    db.commit()
    db.refresh(service)
    return service


@router.delete("/{service_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_service(
    service_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_president_or_admin),
):
    service = _get_service_or_404(db, service_id)
    db.delete(service)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
