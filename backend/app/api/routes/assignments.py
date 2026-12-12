from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import (
    can_manage_ministry,
    get_db,
    is_coordinator_president,
    require_president_or_admin,
    role_value,
)
from app.models import (
    Assignment,
    Ministry,
    MinistryVolunteer,
    ProgramPart,
    ServiceEvent,
    User,
    Volunteer,
)
from app.schemas.schemas import (
    AssignmentCreate,
    AssignmentOut,
    CopyPreviousOut,
    CopyPreviousRequest,
    ServiceEventOut,
)

router = APIRouter(prefix="/api/assignments", tags=["assignments"])

DAILY_POINTS_LIMIT = 3


def _to_out(db: Session, assignment: Assignment) -> AssignmentOut:
    """Monta a resposta com voluntário, ministério e culto aninhados."""
    from app.schemas.schemas import MinistryBrief, ServiceEventOut, VolunteerOut

    service = db.query(ServiceEvent).filter(ServiceEvent.id == assignment.service_id).first()
    ministry = db.query(Ministry).filter(Ministry.id == assignment.ministry_id).first()
    volunteer = db.query(Volunteer).filter(Volunteer.id == assignment.volunteer_id).first()
    return AssignmentOut(
        id=assignment.id,
        role_name=assignment.role_name,
        points=assignment.points,
        created_by=assignment.created_by,
        service=ServiceEventOut.model_validate(service),
        ministry=MinistryBrief.model_validate(ministry),
        volunteer=VolunteerOut.model_validate(volunteer),
    )


@router.get("", response_model=list[AssignmentOut])
def list_assignments(
    service_id: int | None = None,
    ministry_id: int | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_president_or_admin),
):
    query = db.query(Assignment)
    if service_id is not None:
        query = query.filter(Assignment.service_id == service_id)
    if ministry_id is not None:
        query = query.filter(Assignment.ministry_id == ministry_id)
    return [_to_out(db, a) for a in query.order_by(Assignment.id).all()]


@router.post("", response_model=AssignmentOut, status_code=status.HTTP_201_CREATED)
def create_assignment(
    payload: AssignmentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_president_or_admin),
):
    # 1. Silo do presidente (coordenador da Escola Sabatina escala qualquer um)
    if not can_manage_ministry(db, current_user, payload.ministry_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Presidentes só podem criar escalas no seu próprio ministério.",
        )
    ministry = db.query(Ministry).filter(Ministry.id == payload.ministry_id).first()
    if ministry is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ministério não encontrado.")
    if not ministry.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Este ministério está inativo. Ative-o antes de montar a escala.",
        )

    # 2. Voluntário deve estar vinculado ao ministério
    link = (
        db.query(MinistryVolunteer)
        .filter(
            MinistryVolunteer.ministry_id == payload.ministry_id,
            MinistryVolunteer.volunteer_id == payload.volunteer_id,
        )
        .first()
    )
    if link is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="O voluntário não está vinculado a este ministério.",
        )

    try:
        # 3. Bloqueio pessimista na linha do voluntário (serializa requisições concorrentes)
        volunteer = (
            db.query(Volunteer)
            .filter(Volunteer.id == payload.volunteer_id)
            .with_for_update()
            .first()
        )
        if volunteer is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Voluntário não encontrado.")

        # 4. Culto e pontuação já existente no mesmo dia
        service = db.query(ServiceEvent).filter(ServiceEvent.id == payload.service_id).first()
        if service is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Culto não encontrado.")

        duplicate = (
            db.query(Assignment)
            .filter(
                Assignment.service_id == payload.service_id,
                Assignment.ministry_id == payload.ministry_id,
                Assignment.volunteer_id == payload.volunteer_id,
                Assignment.role_name == payload.role_name,
            )
            .first()
        )
        if duplicate is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Este voluntário já está escalado nesta função para este culto.",
            )

        current_points = int(
            db.query(func.coalesce(func.sum(Assignment.points), 0))
            .join(ServiceEvent, ServiceEvent.id == Assignment.service_id)
            .filter(
                Assignment.volunteer_id == payload.volunteer_id,
                ServiceEvent.service_date == service.service_date,
            )
            .scalar()
            or 0
        )

        # 5. Limite diário de pontos
        if current_points + payload.points > DAILY_POINTS_LIMIT:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"Limite diário de {DAILY_POINTS_LIMIT} pontos excedido. "
                    f"O voluntário já possui {current_points} ponto(s) neste dia."
                ),
            )

        assignment = Assignment(
            service_id=payload.service_id,
            ministry_id=payload.ministry_id,
            volunteer_id=payload.volunteer_id,
            role_name=payload.role_name,
            points=payload.points,
            created_by=current_user.id,
        )
        db.add(assignment)
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Este voluntário já está escalado nesta função para este culto.",
        )

    db.refresh(assignment)
    return _to_out(db, assignment)


@router.delete("/{assignment_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_assignment(
    assignment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_president_or_admin),
):
    assignment = db.query(Assignment).filter(Assignment.id == assignment_id).first()
    if assignment is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Escala não encontrada.")

    # Silo: presidente só remove escalas do seu ministério (coordenador, qualquer um)
    if not can_manage_ministry(db, current_user, assignment.ministry_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Presidentes só podem remover escalas do seu próprio ministério.",
        )

    db.delete(assignment)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def _previous_service(db: Session, current: ServiceEvent, ministry_id: int, *, program: bool):
    """Culto anterior mais recente com escala do ministério (ou programa)."""
    query = (
        db.query(ServiceEvent)
        .filter(
            (ServiceEvent.service_date < current.service_date)
            | (
                (ServiceEvent.service_date == current.service_date)
                & (ServiceEvent.start_time < current.start_time)
            )
            | (
                (ServiceEvent.service_date == current.service_date)
                & (ServiceEvent.start_time == current.start_time)
                & (ServiceEvent.id < current.id)
            )
        )
        .order_by(
            ServiceEvent.service_date.desc(),
            ServiceEvent.start_time.desc(),
            ServiceEvent.id.desc(),
        )
    )
    if program:
        query = query.join(ProgramPart, ProgramPart.service_id == ServiceEvent.id)
    else:
        query = query.join(Assignment, Assignment.service_id == ServiceEvent.id).filter(
            Assignment.ministry_id == ministry_id
        )
    return query.first()


@router.post("/copy-previous", response_model=CopyPreviousOut)
def copy_previous_schedule(
    payload: CopyPreviousRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_president_or_admin),
):
    """Copia a escala do culto anterior para o culto atual.

    Traz voluntário+função+pontos do culto anterior mais recente em que
    o ministério teve escala, sem duplicar quem já está escalado no
    atual (mesmo voluntário+função). Para o ministério coordenador
    (Escola Sabatina), copia também o programa do culto anterior com
    programa, sem duplicar partes já existentes (mesmo nome).

    Permissões: presidente comum só o próprio ministério; coordenador
    e admin, qualquer ministério ativo. Programa só admin/coordenador.
    """
    if not can_manage_ministry(db, current_user, payload.ministry_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Presidentes só podem copiar a escala do seu próprio ministério.",
        )
    ministry = db.query(Ministry).filter(Ministry.id == payload.ministry_id).first()
    if ministry is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ministério não encontrado.")
    if not ministry.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Este ministério está inativo. Ative-o antes de montar a escala.",
        )
    current = db.query(ServiceEvent).filter(ServiceEvent.id == payload.service_id).first()
    if current is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Culto não encontrado.")

    result = CopyPreviousOut()

    if payload.include_assignments:
        source = _previous_service(db, current, payload.ministry_id, program=False)
        if source is not None:
            result.source_service = ServiceEventOut.model_validate(source)
            existing = {
                (a.volunteer_id, a.role_name)
                for a in db.query(Assignment)
                .filter(
                    Assignment.service_id == current.id,
                    Assignment.ministry_id == payload.ministry_id,
                )
                .all()
            }
            linked = {
                row[0]
                for row in db.query(MinistryVolunteer.volunteer_id)
                .filter(MinistryVolunteer.ministry_id == payload.ministry_id)
                .all()
            }
            # Pontos já somados no dia do culto atual, por voluntário.
            day_points: dict[int, int] = {}
            for volunteer_id, total in (
                db.query(Assignment.volunteer_id, func.coalesce(func.sum(Assignment.points), 0))
                .join(ServiceEvent, ServiceEvent.id == Assignment.service_id)
                .filter(ServiceEvent.service_date == current.service_date)
                .group_by(Assignment.volunteer_id)
                .all()
            ):
                day_points[volunteer_id] = int(total or 0)
            previous = (
                db.query(Assignment)
                .filter(
                    Assignment.service_id == source.id,
                    Assignment.ministry_id == payload.ministry_id,
                )
                .order_by(Assignment.id)
                .all()
            )
            for item in previous:
                if (item.volunteer_id, item.role_name) in existing:
                    result.skipped += 1
                    continue
                if item.volunteer_id not in linked:
                    # Saiu da equipe desde o culto anterior: não reescala.
                    result.skipped += 1
                    continue
                if day_points.get(item.volunteer_id, 0) + item.points > DAILY_POINTS_LIMIT:
                    result.skipped += 1
                    continue
                db.add(
                    Assignment(
                        service_id=current.id,
                        ministry_id=payload.ministry_id,
                        volunteer_id=item.volunteer_id,
                        role_name=item.role_name,
                        points=item.points,
                        created_by=current_user.id,
                    )
                )
                existing.add((item.volunteer_id, item.role_name))
                day_points[item.volunteer_id] = day_points.get(item.volunteer_id, 0) + item.points
                result.copied += 1

    if payload.include_program and ministry.is_coordinator:
        if role_value(current_user) != "ADMIN" and not is_coordinator_president(db, current_user):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Só o administrador e o presidente da Escola Sabatina montam o programa.",
            )
        source = _previous_service(db, current, payload.ministry_id, program=True)
        if source is not None:
            result.program_source_service = ServiceEventOut.model_validate(source)
            existing_names = {
                part.name.strip().lower()
                for part in db.query(ProgramPart).filter(ProgramPart.service_id == current.id).all()
            }
            next_order = int(
                db.query(func.coalesce(func.max(ProgramPart.sort_order), -1))
                .filter(ProgramPart.service_id == current.id)
                .scalar()
            ) + 1
            previous_parts = (
                db.query(ProgramPart)
                .filter(ProgramPart.service_id == source.id)
                .order_by(ProgramPart.sort_order, ProgramPart.id)
                .all()
            )
            for part in previous_parts:
                if part.name.strip().lower() in existing_names:
                    result.program_skipped += 1
                    continue
                responsible_ministry_id = part.ministry_id
                if responsible_ministry_id is not None:
                    responsible = (
                        db.query(Ministry).filter(Ministry.id == responsible_ministry_id).first()
                    )
                    if responsible is None or not responsible.is_active:
                        # Ministério responsável desativado: parte entra
                        # sem responsável, para redesignar na tela.
                        responsible_ministry_id = None
                db.add(
                    ProgramPart(
                        service_id=current.id,
                        name=part.name,
                        sort_order=next_order,
                        volunteer_id=part.volunteer_id,
                        ministry_id=responsible_ministry_id,
                        notes=part.notes,
                        created_by=current_user.id,
                    )
                )
                existing_names.add(part.name.strip().lower())
                next_order += 1
                result.program_copied += 1

    db.commit()
    return result
