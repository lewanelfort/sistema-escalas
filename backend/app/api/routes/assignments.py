import re
import unicodedata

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
    AssignmentConflictOut,
    AssignmentCreate,
    AssignmentOut,
    RoleSuggestionOut,
    CopyPreviousOut,
    CopyPreviousRequest,
    ServiceEventOut,
)

router = APIRouter(prefix="/api/assignments", tags=["assignments"])

DAILY_POINTS_LIMIT = 3


def normalize_role(role_name: str) -> str:
    """Chave de comparação de função: sem acento/caixa, espaços colapsados."""
    text = unicodedata.normalize("NFD", role_name.strip())
    text = "".join(c for c in text if not unicodedata.combining(c))
    return re.sub(r"\s+", " ", text).lower()


def _role_history(db: Session, ministry_id: int) -> list[RoleSuggestionOut]:
    """Funções já usadas no ministério, agrupadas sem acento/caixa.

    A grafia devolvida é a mais usada do grupo (empate: a mais recente),
    para "Violão"/"violao" não virarem colunas distintas na folha.
    Ordena por frequência e depois recência (data do culto).
    """
    rows = (
        db.query(Assignment.role_name, ServiceEvent.service_date, Assignment.id)
        .join(ServiceEvent, ServiceEvent.id == Assignment.service_id)
        .filter(Assignment.ministry_id == ministry_id)
        .all()
    )
    groups: dict[str, dict] = {}
    for role_name, service_date, assignment_id in rows:
        key = normalize_role(role_name)
        if not key:
            continue
        group = groups.setdefault(key, {"uses": 0, "last": None, "spellings": {}})
        group["uses"] += 1
        recency = (service_date, assignment_id)
        if group["last"] is None or recency > group["last"]:
            group["last"] = recency
        spelling = group["spellings"].setdefault(role_name.strip(), {"uses": 0, "last": None})
        spelling["uses"] += 1
        if spelling["last"] is None or recency > spelling["last"]:
            spelling["last"] = recency
    suggestions = []
    for group in groups.values():
        canonical = max(
            group["spellings"].items(), key=lambda item: (item[1]["uses"], item[1]["last"])
        )[0]
        suggestions.append(
            (group["uses"], group["last"], RoleSuggestionOut(role_name=canonical, uses=group["uses"]))
        )
    suggestions.sort(key=lambda item: (item[0], item[1]), reverse=True)
    return [item[2] for item in suggestions[:50]]


def _canonical_role(db: Session, ministry_id: int, role_name: str) -> str:
    """Se a função já existe no ministério (sem acento/caixa), usa a grafia dela."""
    key = normalize_role(role_name)
    for suggestion in _role_history(db, ministry_id):
        if normalize_role(suggestion.role_name) == key:
            return suggestion.role_name
    return re.sub(r"\s+", " ", role_name.strip())


def _conflicts(
    db: Session, service_id: int, volunteer_id: int, exclude_ministry_id: int
) -> list[AssignmentConflictOut]:
    """Outros ministérios em que a pessoa já está escalada neste culto."""
    rows = (
        db.query(Assignment, Ministry)
        .join(Ministry, Ministry.id == Assignment.ministry_id)
        .filter(
            Assignment.service_id == service_id,
            Assignment.volunteer_id == volunteer_id,
            Assignment.ministry_id != exclude_ministry_id,
        )
        .order_by(Ministry.name, Assignment.role_name)
        .all()
    )
    return [
        AssignmentConflictOut(
            ministry_id=ministry.id, ministry_name=ministry.name, role_name=assignment.role_name
        )
        for assignment, ministry in rows
    ]


def _require_manageable_active_ministry(
    db: Session, user: User, ministry_id: int, forbidden_detail: str
) -> Ministry:
    if not can_manage_ministry(db, user, ministry_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail=forbidden_detail
        )
    ministry = db.query(Ministry).filter(Ministry.id == ministry_id).first()
    if ministry is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ministério não encontrado.")
    if not ministry.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Este ministério está inativo. Ative-o antes de montar a escala.",
        )
    return ministry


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
        conflicts=_conflicts(
            db, assignment.service_id, assignment.volunteer_id, assignment.ministry_id
        ),
    )


@router.get("", response_model=list[AssignmentOut])
def list_assignments(
    service_id: int | None = None,
    ministry_id: int | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_president_or_admin),
):
    # Silo na leitura também: a resposta traz telefone, então presidente
    # comum só lista o próprio ministério. Pedir outro é 403, como nas
    # demais rotas; sem filtro, força o próprio. Admin e coordenadora
    # listam qualquer ministério.
    if role_value(current_user) != "ADMIN" and not is_coordinator_president(
        db, current_user
    ):
        # Órfão não lista: filtro None abriria todos os ministérios.
        if current_user.ministry_id is None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Presidente sem ministério vinculado não acessa as escalas.",
            )
        if ministry_id is not None and ministry_id != current_user.ministry_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Presidentes só acessam as escalas do seu próprio ministério.",
            )
        ministry = (
            db.query(Ministry).filter(Ministry.id == current_user.ministry_id).first()
        )
        if ministry is None or not ministry.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Seu ministério está inativo. Peça ao administrador para ativá-lo.",
            )
        ministry_id = current_user.ministry_id
    query = db.query(Assignment)
    if service_id is not None:
        query = query.filter(Assignment.service_id == service_id)
    if ministry_id is not None:
        query = query.filter(Assignment.ministry_id == ministry_id)
    return [_to_out(db, a) for a in query.order_by(Assignment.id).all()]


@router.get("/roles", response_model=list[RoleSuggestionOut])
def list_role_suggestions(
    ministry_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_president_or_admin),
):
    """Sugestões de função do ministério (histórico), grafia canônica."""
    _require_manageable_active_ministry(
        db, current_user, ministry_id,
        "Presidentes só acessam as funções do seu próprio ministério.",
    )
    return _role_history(db, ministry_id)


@router.get("/conflicts", response_model=list[AssignmentConflictOut])
def list_conflicts(
    service_id: int,
    volunteer_id: int,
    ministry_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_president_or_admin),
):
    """Aviso prévio: onde mais a pessoa serve neste culto (não bloqueia)."""
    _require_manageable_active_ministry(
        db, current_user, ministry_id,
        "Presidentes só acessam as funções do seu próprio ministério.",
    )
    return _conflicts(db, service_id, volunteer_id, ministry_id)


@router.post("", response_model=AssignmentOut, status_code=status.HTTP_201_CREATED)
def create_assignment(
    payload: AssignmentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_president_or_admin),
):
    ministry = _require_manageable_active_ministry(
        db, current_user, payload.ministry_id,
        "Presidentes só podem criar escalas no seu próprio ministério.",
    )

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
        if not volunteer.is_active:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Este voluntário está inativo. Ative-o antes de escalá-lo.",
            )

        service = db.query(ServiceEvent).filter(ServiceEvent.id == payload.service_id).first()
        if service is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Culto não encontrado.")

        # Grafia canônica: "violao" entra como "Violão" se já existe.
        role_name = _canonical_role(db, payload.ministry_id, payload.role_name)
        duplicate = (
            db.query(Assignment)
            .filter(
                Assignment.service_id == payload.service_id,
                Assignment.ministry_id == payload.ministry_id,
                Assignment.volunteer_id == payload.volunteer_id,
                Assignment.role_name == role_name,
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
            role_name=role_name,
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

    # Alheia e inexistente respondem igual, sem enumerar ID.
    if role_value(current_user) != "ADMIN" and not is_coordinator_president(
        db, current_user
    ):
        if assignment.ministry_id != current_user.ministry_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Escala não encontrada."
            )
        ministry = db.query(Ministry).filter(Ministry.id == assignment.ministry_id).first()
        if ministry is None or not ministry.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Seu ministério está inativo. Peça ao administrador para ativá-lo.",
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
    ministry = _require_manageable_active_ministry(
        db, current_user, payload.ministry_id,
        "Presidentes só podem copiar a escala do seu próprio ministério.",
    )
    current = db.query(ServiceEvent).filter(ServiceEvent.id == payload.service_id).first()
    if current is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Culto não encontrado.")

    result = CopyPreviousOut()

    if payload.include_assignments:
        source = _previous_service(db, current, payload.ministry_id, program=False)
        if source is not None:
            result.source_service = ServiceEventOut.model_validate(source)
            previous = (
                db.query(Assignment)
                .filter(
                    Assignment.service_id == source.id,
                    Assignment.ministry_id == payload.ministry_id,
                )
                .order_by(Assignment.id)
                .all()
            )
            # Trava em ordem de id: sem isso a soma muda antes do commit.
            locked = (
                db.query(Volunteer)
                .filter(Volunteer.id.in_({item.volunteer_id for item in previous}))
                .order_by(Volunteer.id)
                .with_for_update()
                .all()
                if previous
                else []
            )
            active_ids = {volunteer.id for volunteer in locked if volunteer.is_active}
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
            for item in previous:
                if (item.volunteer_id, item.role_name) in existing:
                    result.skipped += 1
                    continue
                if item.volunteer_id not in active_ids:
                    # Inativo desde o culto anterior: não reescala.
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
                volunteer_id = part.volunteer_id
                if volunteer_id is not None:
                    volunteer = (
                        db.query(Volunteer).filter(Volunteer.id == volunteer_id).first()
                    )
                    if volunteer is None or not volunteer.is_active:
                        # Inativo não entra no programa; a parte entra
                        # sem pessoa, para redesignar na tela.
                        volunteer_id = None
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
                        volunteer_id=volunteer_id,
                        ministry_id=responsible_ministry_id,
                        notes=part.notes,
                        created_by=current_user.id,
                    )
                )
                existing_names.add(part.name.strip().lower())
                next_order += 1
                result.program_copied += 1

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A escala mudou durante a cópia. Tente copiar de novo.",
        )
    return result
