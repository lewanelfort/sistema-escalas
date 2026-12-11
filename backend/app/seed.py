"""Dados iniciais (idempotentes): ADMIN, ministerios, voluntarios, presidente e cultos."""

import os
from datetime import date, time, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import SessionLocal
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
PRESIDENT_PASSWORD = os.getenv("PRESIDENT_PASSWORD", "")  # Apenas para ambiente academico; altere depois.


MINISTRIES = [
    {"name": "Louvor", "description": "Ministerio de musica e adoracao", "color_hex": "#7C3AED"},
    {"name": "Midia", "description": "Ministerio de som, imagem e transmissao", "color_hex": "#0EA5E9"},
    {"name": "Recepcao", "description": "Ministerio de acolhimento dos visitantes", "color_hex": "#10B981"},
]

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
    "Louvor": [0, 1],
    "Midia": [1, 2],
    "Recepcao": [2, 3],
}


def _next_sunday(reference: date) -> date:
    """Proximo domingo estrito a partir da data de referencia."""
    days_ahead = (6 - reference.weekday()) % 7
    return reference + timedelta(days=days_ahead or 7)


def _seed_admin(db: Session) -> None:
    exists = db.scalar(select(User.id).where(User.email == settings.ADMIN_EMAIL))
    if exists is None:
        db.add(
            User(
                name="Administrador",
                email=settings.ADMIN_EMAIL,
                hashed_password=hash_password(settings.ADMIN_PASSWORD),
                role=UserRole.ADMIN,
                ministry_id=None,
                is_active=True,
            )
        )


def _seed_ministries(db: Session) -> dict[str, Ministry]:
    result: dict[str, Ministry] = {}
    for data in MINISTRIES:
        ministry = db.scalar(select(Ministry).where(Ministry.name == data["name"]))
        if ministry is None:
            ministry = Ministry(**data, is_active=True)
            db.add(ministry)
        result[data["name"]] = ministry
    db.flush()
    return result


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
                name="Presidente do Louvor",
                email=PRESIDENT_EMAIL,
                hashed_password=hash_password(PRESIDENT_PASSWORD),
                role=UserRole.PRESIDENT,
                ministry_id=ministries["Louvor"].id,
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


def seed_database(db: Session) -> None:
    """Executa todo o seed dentro de uma unica transacao."""
    _seed_admin(db)
    ministries = _seed_ministries(db)
    volunteers = _seed_volunteers(db)
    _seed_ministry_links(db, ministries, volunteers)
    _seed_president(db, ministries)
    _seed_services(db)
    db.commit()


def run_seed() -> None:
    with SessionLocal() as db:
        seed_database(db)
