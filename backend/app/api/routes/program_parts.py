"""Programa da Escola Sabatina por evento.

O presidente coordenador (Escola Sabatina) monta as partes do
programa de sábado — abertura, louvor, oração, classes etc. — e
designa o voluntário e/ou o ministério responsável por cada parte.
Leitura para presidente e admin (a Escala Geral pública traz o
programa no próprio payload); escrita só admin e presidente
coordenador.
"""

from typing import List

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.deps import (
    get_db,
    require_coordinator_or_admin,
    require_president_or_admin,
    role_value,
)
from app.core.ministry_catalog import DEFAULT_PROGRAM_PARTS
from app.models import Ministry, ProgramPart, ServiceEvent, User, Volunteer
from app.schemas.schemas import (
    ProgramPartCreate,
    ProgramPartOut,
    ProgramPartReorder,
    ProgramPartUpdate,
)

router = APIRouter(prefix="/api/services/{service_id}/program-parts", tags=["program-parts"])


def to_out(db: Session, part: ProgramPart) -> ProgramPartOut:
    volunteer = (
        db.query(Volunteer).filter(Volunteer.id == part.volunteer_id).first()
        if part.volunteer_id
        else None
    )
    ministry = (
        db.query(Ministry).filter(Ministry.id == part.ministry_id).first()
        if part.ministry_id
        else None
    )
    return ProgramPartOut(
        id=part.id,
        service_id=part.service_id,
        name=part.name,
        sort_order=part.sort_order,
        volunteer_id=part.volunteer_id,
        volunteer_name=volunteer.full_name if volunteer else None,
        ministry_id=part.ministry_id,
        ministry_name=ministry.name if ministry else None,
        ministry_color_hex=ministry.color_hex if ministry else None,
        notes=part.notes,
    )


def _service_or_404(db: Session, service_id: int) -> ServiceEvent:
    service = db.query(ServiceEvent).filter(ServiceEvent.id == service_id).first()
    if service is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Culto não encontrado.")
    return service


def _validate_refs(db: Session, volunteer_id: int | None, ministry_id: int | None) -> None:
    if volunteer_id is not None:
        volunteer = db.query(Volunteer).filter(Volunteer.id == volunteer_id).first()
        if volunteer is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Voluntário não encontrado."
            )
        if not volunteer.is_active:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Este voluntário está inativo. Ative-o antes de pô-lo no programa.",
            )
    if ministry_id is not None:
        ministry = db.query(Ministry).filter(Ministry.id == ministry_id).first()
        if ministry is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Ministério não encontrado."
            )
        if not ministry.is_active:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Este ministério está inativo. Ative-o antes de designá-lo no programa.",
            )


def _ordered(db: Session, service_id: int) -> list[ProgramPart]:
    return (
        db.query(ProgramPart)
        .filter(ProgramPart.service_id == service_id)
        .order_by(ProgramPart.sort_order, ProgramPart.id)
        .all()
    )


@router.get("", response_model=List[ProgramPartOut])
def list_program_parts(
    service_id: int,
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
                detail="Presidente sem ministério vinculado não acessa o programa.",
            )
        if not ministry.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Seu ministério está inativo. Peça ao administrador para ativá-lo.",
            )
    _service_or_404(db, service_id)
    return [to_out(db, part) for part in _ordered(db, service_id)]


@router.post("/default-template", response_model=List[ProgramPartOut], status_code=status.HTTP_201_CREATED)
def create_default_template(
    service_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_coordinator_or_admin),
):
    """Semeia as partes padrão num evento ainda sem programa."""
    _service_or_404(db, service_id)
    existing = _ordered(db, service_id)
    if existing:
        return [to_out(db, part) for part in existing]
    parts = [
        ProgramPart(
            service_id=service_id,
            name=name,
            sort_order=index,
            created_by=current_user.id,
        )
        for index, name in enumerate(DEFAULT_PROGRAM_PARTS)
    ]
    db.add_all(parts)
    db.commit()
    return [to_out(db, part) for part in _ordered(db, service_id)]


@router.post("", response_model=ProgramPartOut, status_code=status.HTTP_201_CREATED)
def create_program_part(
    service_id: int,
    payload: ProgramPartCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_coordinator_or_admin),
):
    _service_or_404(db, service_id)
    _validate_refs(db, payload.volunteer_id, payload.ministry_id)
    next_order = (
        db.query(func.coalesce(func.max(ProgramPart.sort_order), -1))
        .filter(ProgramPart.service_id == service_id)
        .scalar()
    )
    part = ProgramPart(
        service_id=service_id,
        name=payload.name.strip(),
        sort_order=int(next_order) + 1,
        volunteer_id=payload.volunteer_id,
        ministry_id=payload.ministry_id,
        notes=(payload.notes or "").strip() or None,
        created_by=current_user.id,
    )
    db.add(part)
    db.commit()
    db.refresh(part)
    return to_out(db, part)


@router.post("/reorder", response_model=List[ProgramPartOut])
def reorder_program_parts(
    service_id: int,
    payload: ProgramPartReorder,
    db: Session = Depends(get_db),
    _: User = Depends(require_coordinator_or_admin),
):
    _service_or_404(db, service_id)
    parts = {part.id: part for part in _ordered(db, service_id)}
    # Duplicado passaria no conjunto e deixaria a ordem com buraco.
    if len(payload.ordered_ids) != len(parts) or set(payload.ordered_ids) != set(parts):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A nova ordem precisa incluir todas as partes do programa.",
        )
    for index, part_id in enumerate(payload.ordered_ids):
        parts[part_id].sort_order = index
    db.commit()
    return [to_out(db, part) for part in _ordered(db, service_id)]


@router.put("/{part_id}", response_model=ProgramPartOut)
def update_program_part(
    service_id: int,
    part_id: int,
    payload: ProgramPartUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_coordinator_or_admin),
):
    _service_or_404(db, service_id)
    part = (
        db.query(ProgramPart)
        .filter(ProgramPart.id == part_id, ProgramPart.service_id == service_id)
        .first()
    )
    if part is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Parte do programa não encontrada.")
    data = payload.model_dump(exclude_unset=True)
    # Inativo antigo não trava editar o resto da parte.
    _validate_refs(
        db,
        data.get("volunteer_id") if "volunteer_id" in data else None,
        data.get("ministry_id", part.ministry_id),
    )
    for field, value in data.items():
        if field in ("name", "notes") and isinstance(value, str):
            value = value.strip() or None
        setattr(part, field, value)
    db.commit()
    db.refresh(part)
    return to_out(db, part)


@router.delete("/{part_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_program_part(
    service_id: int,
    part_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_coordinator_or_admin),
):
    _service_or_404(db, service_id)
    part = (
        db.query(ProgramPart)
        .filter(ProgramPart.id == part_id, ProgramPart.service_id == service_id)
        .first()
    )
    if part is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Parte do programa não encontrada.")
    db.delete(part)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
