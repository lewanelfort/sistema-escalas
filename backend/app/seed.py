"""Dados iniciais idempotentes.

Por padrão (produção) cria apenas o ADMIN (de ADMIN_EMAIL/ADMIN_PASSWORD)
e os ministérios base. Voluntários, cultos e presidente de exemplo só
entram com SEED_DEMO=true explícito (demonstração local).
Reiniciar nunca duplica registros nem sobrescreve senha já trocada:
o admin só é criado se ainda não existir um usuário com aquele e-mail.
"""

import logging
import os
from datetime import date, time, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import SessionLocal
from app.core.ministry_catalog import MINISTRY_CATALOG
from app.core.security import hash_password
from app.models import (
    Ministry,
    MinistryVolunteer,
    ServiceEvent,
    User,
    UserRole,
    Volunteer,
)


# Credenciais do presidente de exemplo vêm do ambiente (ver .env.example).
# Sem as variáveis definidas, o seed simplesmente não cria esse usuário.
PRESIDENT_EMAIL = os.getenv("PRESIDENT_EMAIL", "")
PRESIDENT_PASSWORD = os.getenv("PRESIDENT_PASSWORD", "")

logger = logging.getLogger(__name__)  # Apenas para ambiente academico; altere depois.


MINISTRIES = [
    {"name": "Ministério da Música", "description": "Cuida do louvor e da música dos cultos e programações, incluindo equipes de louvor, corais e instrumentistas.", "color_hex": "#7C3AED"},
    {"name": "Mídia", "description": "Ministério de som, imagem e transmissão", "color_hex": "#0EA5E9"},
    {"name": "Recepção", "description": "Ministério de acolhimento dos visitantes", "color_hex": "#10B981"},
]

# Nomes sem acento usados por versões antigas do seed: se já existirem no
# banco, são reaproveitados (e ganham o acento) em vez de duplicar.
LEGACY_MINISTRY_NAMES = {"Ministério da Música": "Louvor", "Mídia": "Midia", "Recepção": "Recepcao"}

VOLUNTEERS = [
    {
        "full_name": "Ana Souza",
        "phone": "+55 11 90000-0001",
        "avatar_url": "https://i.pravatar.cc/150?img=47",
        "notes": "Vocal principal",
    },
    {
        "full_name": "Bruno Lima",
        "phone": "+55 11 90000-0002",
        "avatar_url": "https://i.pravatar.cc/150?img=12",
        "notes": "Teclado e violao",
    },
    {
        "full_name": "Carla Mendes",
        "phone": "+55 11 90000-0003",
        "avatar_url": "https://i.pravatar.cc/150?img=32",
        "notes": "Operadora de mesa de som",
    },
    {
        "full_name": "Diego Ferreira",
        "phone": "+55 11 90000-0004",
        "avatar_url": "https://i.pravatar.cc/150?img=68",
        "notes": "Acolhimento na porta principal",
    },
]

# Indices dos voluntarios (na lista VOLUNTEERS) vinculados a cada ministerio.
MINISTRY_LINKS = {
    "Ministério da Música": [0, 1],
    "Mídia": [1, 2],
    "Recepção": [2, 3],
}


def _next_sunday(reference: date) -> date:
    """Proximo domingo estrito a partir da data de referencia."""
    days_ahead = (6 - reference.weekday()) % 7
    return reference + timedelta(days=days_ahead or 7)


def _seed_admin(db: Session) -> None:
    email = settings.ADMIN_EMAIL.strip()
    if email:
        exists = db.scalar(select(User.id).where(User.email == email))
        if exists is not None:
            return  # já existe: não duplica nem mexe na senha atual
    if not email or len(settings.ADMIN_PASSWORD) < 6:
        # Sem credenciais não se inventa senha padrão: a subida falha com
        # mensagem clara para corrigir as variáveis de ambiente.
        raise RuntimeError(
            "ADMIN_EMAIL/ADMIN_PASSWORD não definidos (ou senha com menos de "
            "6 caracteres) e ainda não existe usuário admin no banco. "
            "Defina as variáveis de ambiente ADMIN_EMAIL e ADMIN_PASSWORD "
            "e reinicie o serviço."
        )
    db.add(
        User(
            name="Administrador",
            email=email,
            hashed_password=hash_password(settings.ADMIN_PASSWORD),
            role=UserRole.ADMIN,
            ministry_id=None,
            is_active=True,
        )
    )
    logger.info("Usuário admin criado a partir das variáveis de ambiente.")


def _seed_ministries(db: Session) -> dict[str, Ministry]:
    result: dict[str, Ministry] = {}
    for data in MINISTRIES:
        ministry = db.scalar(select(Ministry).where(Ministry.name == data["name"]))
        if ministry is None and data["name"] in LEGACY_MINISTRY_NAMES:
            ministry = db.scalar(
                select(Ministry).where(
                    Ministry.name == LEGACY_MINISTRY_NAMES[data["name"]]
                )
            )
            if ministry is not None:
                ministry.name = data["name"]
        if ministry is None:
            ministry = Ministry(**data, is_active=True)
            db.add(ministry)
        result[data["name"]] = ministry
    db.flush()
    _seed_ministry_catalog(db)
    # O catálogo pode ter renomeado/mesclado registros (Louvor ->
    # Ministério da Música): relê os base para devolver os ids certos.
    for data in MINISTRIES:
        ministry = db.scalar(select(Ministry).where(Ministry.name == data["name"]))
        if ministry is not None:
            result[data["name"]] = ministry
    return result


def _merge_legacy_louvor(db: Session) -> None:
    """Louvor antigo + Ministério da Música do catálogo = um só.

    Se os dois existirem, move presidente, voluntários, escalas e
    partes do programa do duplicado para o registro antigo (que será
    renomeado), sem perder dados, e apaga o duplicado.
    """
    from app.models import Assignment, ProgramPart

    legacy = db.scalar(select(Ministry).where(Ministry.name == "Louvor"))
    catalog = db.scalar(
        select(Ministry).where(Ministry.name == "Ministério da Música")
    )
    if legacy is None or catalog is None or legacy.id == catalog.id:
        return
    for user in db.scalars(select(User).where(User.ministry_id == catalog.id)):
        user.ministry_id = legacy.id
    for link in db.scalars(
        select(MinistryVolunteer).where(MinistryVolunteer.ministry_id == catalog.id)
    ):
        exists = db.scalar(
            select(MinistryVolunteer.id).where(
                MinistryVolunteer.ministry_id == legacy.id,
                MinistryVolunteer.volunteer_id == link.volunteer_id,
            )
        )
        if exists is None:
            link.ministry_id = legacy.id
        else:
            db.delete(link)
    for assignment in db.scalars(
        select(Assignment).where(Assignment.ministry_id == catalog.id)
    ):
        duplicate = db.scalar(
            select(Assignment.id).where(
                Assignment.service_id == assignment.service_id,
                Assignment.ministry_id == legacy.id,
                Assignment.volunteer_id == assignment.volunteer_id,
                Assignment.role_name == assignment.role_name,
            )
        )
        if duplicate is None:
            assignment.ministry_id = legacy.id
        else:
            db.delete(assignment)
    for part in db.scalars(
        select(ProgramPart).where(ProgramPart.ministry_id == catalog.id)
    ):
        part.ministry_id = legacy.id
    db.flush()
    db.delete(catalog)
    db.flush()


def _seed_ministry_catalog(db: Session) -> None:
    """Catálogo oficial IASD, idempotente e sem apagar nada.

    Ministério que já existe (pelo slug ou pelo nome) é preservado:
    nome, cor, ativo/inativo e logo ficam como o admin deixou; só
    ganha slug, descrição (se vazia) e o papel coordenador. Os novos
    nascem como o catálogo manda (inativos, exceto Escola Sabatina).
    """
    _merge_legacy_louvor(db)
    for data in MINISTRY_CATALOG:
        ministry = db.scalar(select(Ministry).where(Ministry.slug == data["slug"]))
        if ministry is None:
            ministry = db.scalar(select(Ministry).where(Ministry.name == data["name"]))
        if ministry is None and data["slug"] == "ministerio-da-musica":
            ministry = db.scalar(select(Ministry).where(Ministry.name == "Louvor"))
            if ministry is not None:
                ministry.name = data["name"]
                ministry.is_active = True
        if ministry is None:
            db.add(Ministry(**data))
            continue
        ministry.slug = data["slug"]
        if not ministry.description:
            ministry.description = data["description"]
        if data["is_coordinator"]:
            ministry.is_coordinator = True
    db.flush()


def _seed_volunteers(db: Session) -> list[Volunteer]:
    result: list[Volunteer] = []
    for data in VOLUNTEERS:
        volunteer = db.scalar(select(Volunteer).where(Volunteer.full_name == data["full_name"]))
        if volunteer is None:
            volunteer = Volunteer(**data, is_active=True)
            db.add(volunteer)
        result.append(volunteer)
    db.flush()
    return result


def _seed_ministry_links(
    db: Session, ministries: dict[str, Ministry], volunteers: list[Volunteer]
) -> None:
    for ministry_name, indexes in MINISTRY_LINKS.items():
        ministry = ministries[ministry_name]
        for idx in indexes:
            volunteer = volunteers[idx]
            exists = db.scalar(
                select(MinistryVolunteer.id).where(
                    MinistryVolunteer.ministry_id == ministry.id,
                    MinistryVolunteer.volunteer_id == volunteer.id,
                )
            )
            if exists is None:
                db.add(MinistryVolunteer(ministry_id=ministry.id, volunteer_id=volunteer.id))
    db.flush()


def _seed_president(db: Session, ministries: dict[str, Ministry]) -> None:
    if not PRESIDENT_EMAIL or not PRESIDENT_PASSWORD:
        return
    exists = db.scalar(select(User.id).where(User.email == PRESIDENT_EMAIL))
    if exists is None:
        db.add(
            User(
                name="Presidente da Música",
                email=PRESIDENT_EMAIL,
                hashed_password=hash_password(PRESIDENT_PASSWORD),
                role=UserRole.PRESIDENT,
                ministry_id=ministries["Ministério da Música"].id,
                is_active=True,
            )
        )


def _seed_services(db: Session) -> None:
    sunday = _next_sunday(date.today())
    wednesday = sunday + timedelta(days=3)
    services = [
        {
            "title": "Culto de Celebracao",
            "service_date": sunday,
            "start_time": time(18, 30),
            "end_time": time(20, 30),
            "notes": "Culto dominical principal",
        },
        {
            "title": "Culto de Oracao",
            "service_date": wednesday,
            "start_time": time(19, 30),
            "end_time": time(21, 0),
            "notes": "Culto de oracao semanal",
        },
    ]
    for data in services:
        exists = db.scalar(
            select(ServiceEvent.id).where(
                ServiceEvent.title == data["title"],
                ServiceEvent.service_date == data["service_date"],
            )
        )
        if exists is None:
            db.add(ServiceEvent(**data))


def seed_database(db: Session, demo: bool | None = None) -> None:
    """Executa o seed numa única transação.

    demo=None usa settings.SEED_DEMO. Sem demo, só admin + ministérios.
    """
    if demo is None:
        demo = settings.SEED_DEMO
    _seed_admin(db)
    ministries = _seed_ministries(db)
    if demo:
        volunteers = _seed_volunteers(db)
        _seed_ministry_links(db, ministries, volunteers)
        _seed_president(db, ministries)
        _seed_services(db)
    db.commit()


def run_seed() -> None:
    with SessionLocal() as db:
        seed_database(db)
