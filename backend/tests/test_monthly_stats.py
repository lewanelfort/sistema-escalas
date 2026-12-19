"""Números do mês: só admin, só contagens, mês certo."""

from datetime import date, time

from app.models import Assignment, ServiceEvent, User, UserRole, UserStatus


def _seed_month(db, world):
    fora_do_mes = ServiceEvent(
        title="Culto de Fevereiro", service_date=date(2027, 2, 6),
        start_time=time(9, 0),
    )
    pendente = User(
        name="Presidente Pendente", email="pendente@exemplo.com",
        role=UserRole.PRESIDENT, ministry_id=world.recepcao.id,
        status=UserStatus.PENDING.value,
    )
    db.add_all([fora_do_mes, pendente])
    db.flush()
    db.add_all([
        Assignment(service_id=world.sabado.id, ministry_id=world.musica.id,
                   volunteer_id=world.voluntaria.id, role_name="Violão",
                   created_by=world.admin.id),
        Assignment(service_id=world.sabado.id, ministry_id=world.recepcao.id,
                   volunteer_id=world.voluntario.id, role_name="Porta",
                   created_by=world.admin.id),
        Assignment(service_id=world.domingo.id, ministry_id=world.musica.id,
                   volunteer_id=world.voluntaria.id, role_name="Voz",
                   created_by=world.admin.id),
        Assignment(service_id=fora_do_mes.id, ministry_id=world.musica.id,
                   volunteer_id=world.voluntaria.id, role_name="Violão",
                   created_by=world.admin.id),
    ])
    db.commit()


def test_admin_ve_contagens_do_mes(client, db, world):
    _seed_month(db, world)
    res = client.get(
        "/api/admin/monthly-stats",
        params={"year": 2027, "month": 1},
        headers=world.auth(world.admin),
    )
    assert res.status_code == 200
    assert res.json() == {
        "year": 2027,
        "month": 1,
        "active_ministries": 3,
        "volunteers": 2,
        "services": 3,
        "services_with_assignments": 2,
        "assignments": 3,
        "approved_presidents": 2,
    }


def test_presidente_comum_recebe_403(client, world):
    res = client.get(
        "/api/admin/monthly-stats", headers=world.auth(world.pres_musica)
    )
    assert res.status_code == 403


def test_coordenadora_recebe_403(client, world):
    res = client.get(
        "/api/admin/monthly-stats", headers=world.auth(world.pres_escola)
    )
    assert res.status_code == 403


def test_sem_parametros_usa_mes_anterior_e_mes_invalido_recusa(client, world):
    today = date.today()
    expected_month = today.month - 1 or 12
    expected_year = today.year - (1 if today.month == 1 else 0)
    res = client.get("/api/admin/monthly-stats", headers=world.auth(world.admin))
    assert res.status_code == 200
    assert (res.json()["year"], res.json()["month"]) == (expected_year, expected_month)

    res = client.get(
        "/api/admin/monthly-stats",
        params={"year": 2027, "month": 13},
        headers=world.auth(world.admin),
    )
    assert res.status_code == 422
