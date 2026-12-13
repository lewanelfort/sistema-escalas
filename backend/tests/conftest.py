"""Base da suíte: SQLite em memória + TestClient, sem tocar no banco real.

As variáveis de ambiente precisam existir antes de importar o app
(`settings` é lido na importação), por isso são definidas aqui no topo.
O `lifespan` (init_db/seed) não roda: o TestClient é usado sem
context manager e o banco de teste nasce do `create_all` abaixo.
"""

import os
from datetime import date, time
from types import SimpleNamespace

os.environ.setdefault("DATABASE_URL", "sqlite://")
os.environ.setdefault("SECRET_KEY", "chave-de-teste-nao-usar-em-producao")

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.deps import get_db
from app.core.database import Base
from app.core.security import create_access_token
from app.main import app
from app.models import (
    Ministry,
    MinistryVolunteer,
    ServiceEvent,
    User,
    UserRole,
    Volunteer,
)


@pytest.fixture()
def db():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


@pytest.fixture()
def client(db):
    def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()


@pytest.fixture()
def world(db):
    """Ministérios, usuários, voluntários e cultos mínimos das regras."""
    musica = Ministry(name="Ministério da Música", slug="musica", is_active=True)
    recepcao = Ministry(name="Recepção", slug="recepcao", is_active=True)
    escola = Ministry(
        name="Escola Sabatina", slug="escola-sabatina",
        is_active=True, is_coordinator=True,
    )
    inativo = Ministry(name="Ministério Inativo", slug="inativo", is_active=False)
    db.add_all([musica, recepcao, escola, inativo])
    db.flush()

    admin = User(name="Admin", email="admin@exemplo.com", role=UserRole.ADMIN)
    pres_musica = User(
        name="Presidente Música", email="musica@exemplo.com",
        role=UserRole.PRESIDENT, ministry_id=musica.id,
    )
    pres_escola = User(
        name="Presidente Escola Sabatina", email="escola@exemplo.com",
        role=UserRole.PRESIDENT, ministry_id=escola.id,
    )
    db.add_all([admin, pres_musica, pres_escola])
    db.flush()

    voluntaria = Volunteer(full_name="Mariana Souza", phone="+5596999999999")
    voluntario = Volunteer(full_name="João Pedro Lima")
    db.add_all([voluntaria, voluntario])
    db.flush()
    for ministry in (musica, recepcao, escola, inativo):
        db.add(MinistryVolunteer(ministry_id=ministry.id, volunteer_id=voluntaria.id))
    db.add(MinistryVolunteer(ministry_id=musica.id, volunteer_id=voluntario.id))

    sabado = ServiceEvent(
        title="Culto de Sábado", service_date=date(2027, 1, 2),
        start_time=time(9, 0),
    )
    sabado_noite = ServiceEvent(
        title="Culto da Noite", service_date=date(2027, 1, 2),
        start_time=time(19, 0),
    )
    domingo = ServiceEvent(
        title="Culto de Domingo", service_date=date(2027, 1, 3),
        start_time=time(19, 0),
    )
    db.add_all([sabado, sabado_noite, domingo])
    db.commit()

    def auth(user):
        token = create_access_token(str(user.id), user.role.value)
        return {"Authorization": f"Bearer {token}"}

    return SimpleNamespace(
        musica=musica, recepcao=recepcao, escola=escola, inativo=inativo,
        admin=admin, pres_musica=pres_musica, pres_escola=pres_escola,
        voluntaria=voluntaria, voluntario=voluntario,
        sabado=sabado, sabado_noite=sabado_noite, domingo=domingo,
        auth=auth,
    )


def escalar(client, world, user, *, service, ministry, volunteer, role, points=1):
    return client.post(
        "/api/assignments",
        headers=world.auth(user),
        json={
            "service_id": service.id,
            "ministry_id": ministry.id,
            "volunteer_id": volunteer.id,
            "role_name": role,
            "points": points,
        },
    )
