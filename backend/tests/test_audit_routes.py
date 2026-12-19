"""Regressões da auditoria de 2026-12-19 nas rotas (itens 1, 2, 3, 11, 12)."""

from datetime import date, time, timedelta

from app.models import (
    Assignment,
    Ministry,
    MinistryVolunteer,
    ProgramPart,
    ServiceEvent,
    User,
    UserRole,
    Volunteer,
)
from tests.conftest import escalar


def _user(db, email, role, ministry_id=None):
    user = User(name=email, email=email, role=role, ministry_id=ministry_id)
    db.add(user)
    db.commit()
    return user


def _assignment(db, world, *, service, ministry, volunteer, role="Apoio", points=1):
    item = Assignment(
        service_id=service.id, ministry_id=ministry.id,
        volunteer_id=volunteer.id, role_name=role, points=points,
        created_by=world.admin.id,
    )
    db.add(item)
    db.commit()
    return item


def test_presidente_nao_escreve_culto(client, world):
    payload = {"title": "Culto Novo", "service_date": "2027-01-09", "start_time": "09:00"}
    batch = {
        "title": "Sábados", "weekdays": [5], "year": 2027, "month": 2,
        "start_time": "09:00",
    }
    for user in (world.pres_musica, world.pres_escola):
        headers = world.auth(user)
        assert client.post("/api/services", headers=headers, json=payload).status_code == 403
        assert client.post("/api/services/batch", headers=headers, json=batch).status_code == 403
        assert client.put(
            f"/api/services/{world.sabado.id}", headers=headers, json={"title": "Mudou"}
        ).status_code == 403
        assert client.delete(
            f"/api/services/{world.sabado.id}", headers=headers
        ).status_code == 403
    r = client.post("/api/services", headers=world.auth(world.admin), json=payload)
    assert r.status_code == 201


def test_presidente_orfao_nao_acessa_rotas_de_presidente(client, db, world):
    orfao = _user(db, "orfao@exemplo.com", UserRole.PRESIDENT)
    headers = world.auth(orfao)
    # O furo era listar sem filtro e receber todos os ministérios.
    assert client.get("/api/assignments", headers=headers).status_code == 403
    assert client.get(
        "/api/assignments", headers=headers, params={"ministry_id": world.musica.id}
    ).status_code == 403
    assert client.get(
        "/api/assignments/roles", headers=headers, params={"ministry_id": world.musica.id}
    ).status_code == 403
    assert client.get("/api/services", headers=headers).status_code == 403
    assert client.get("/api/volunteers", headers=headers).status_code == 403
    assert client.get(
        "/api/volunteers/daily-points", headers=headers, params={"date": "2027-01-02"}
    ).status_code == 403
    assert client.get(
        f"/api/services/{world.sabado.id}/program-parts", headers=headers
    ).status_code == 403
    assert client.get(
        f"/api/ministries/{world.musica.id}/volunteers", headers=headers
    ).status_code == 403
    assert client.post(
        f"/api/ministries/{world.musica.id}/volunteers/{world.voluntario.id}",
        headers=headers,
    ).status_code == 403
    r = escalar(client, world, orfao, service=world.sabado, ministry=world.musica,
                volunteer=world.voluntaria, role="Violão")
    assert r.status_code == 403


def test_presidente_de_ministerio_inativo_nao_lista_nem_vincula(client, db, world):
    pres = _user(db, "inativo@exemplo.com", UserRole.PRESIDENT, world.inativo.id)
    headers = world.auth(pres)
    assert client.get("/api/assignments", headers=headers).status_code == 403
    assert client.get(
        "/api/assignments", headers=headers, params={"ministry_id": world.inativo.id}
    ).status_code == 403
    assert client.get(
        f"/api/ministries/{world.inativo.id}/volunteers", headers=headers
    ).status_code == 403
    assert client.post(
        f"/api/ministries/{world.inativo.id}/volunteers/{world.voluntario.id}",
        headers=headers,
    ).status_code == 403
    assert client.delete(
        f"/api/ministries/{world.inativo.id}/volunteers/{world.voluntaria.id}",
        headers=headers,
    ).status_code == 403
    assert client.get("/api/services", headers=headers).status_code == 403
    assert client.get("/api/volunteers", headers=headers).status_code == 403
    assert client.get(
        f"/api/services/{world.sabado.id}/program-parts", headers=headers
    ).status_code == 403
    # Admin continua podendo arrumar a equipe do ministério inativo.
    r = client.get(
        f"/api/ministries/{world.inativo.id}/volunteers",
        headers=world.auth(world.admin),
    )
    assert r.status_code == 200


def test_volunteer_aprovado_so_ve_o_publico(client, db, world):
    voluntario = _user(db, "voluntario@exemplo.com", UserRole.VOLUNTEER)
    headers = world.auth(voluntario)
    assert client.get("/api/services", headers=headers).status_code == 403
    assert client.get(
        f"/api/services/{world.sabado.id}/program-parts", headers=headers
    ).status_code == 403
    assert client.get("/api/assignments", headers=headers).status_code == 403
    assert client.get("/api/volunteers", headers=headers).status_code == 403
    # Público necessário: ministérios ativos (logo e cor) e Escala Geral.
    assert client.get("/api/ministries", headers=headers).status_code == 200
    assert client.get("/api/schedule/general", headers=headers).status_code == 200


def test_mover_data_do_culto_revalida_pontos(client, db, world):
    # 3 pontos no sábado e 2 no domingo: mover o domingo para sábado fura.
    _assignment(db, world, service=world.sabado, ministry=world.musica,
                volunteer=world.voluntaria, role="Violão", points=2)
    _assignment(db, world, service=world.sabado_noite, ministry=world.recepcao,
                volunteer=world.voluntaria, role="Porta", points=1)
    _assignment(db, world, service=world.domingo, ministry=world.musica,
                volunteer=world.voluntaria, role="Violão", points=2)
    headers = world.auth(world.admin)
    r = client.put(
        f"/api/services/{world.domingo.id}", headers=headers,
        json={"service_date": "2027-01-02"},
    )
    assert r.status_code == 409
    r = client.put(
        f"/api/services/{world.domingo.id}", headers=headers,
        json={"service_date": "2027-01-04"},
    )
    assert r.status_code == 200
    assert r.json()["service_date"] == "2027-01-04"


def test_excluir_usuario_com_historico_e_409(client, db, world):
    _assignment(db, world, service=world.sabado, ministry=world.musica,
                volunteer=world.voluntaria)
    # A escala acima foi criada pelo admin; excluir o admin é barrado
    # antes por ser a própria conta, então cria uma do presidente.
    db.query(Assignment).update({Assignment.created_by: world.pres_musica.id})
    db.commit()
    r = client.delete(
        f"/api/users/{world.pres_musica.id}", headers=world.auth(world.admin)
    )
    assert r.status_code == 409
    sem_historico = _user(db, "sem-historico@exemplo.com", UserRole.VOLUNTEER)
    r = client.delete(
        f"/api/users/{sem_historico.id}", headers=world.auth(world.admin)
    )
    assert r.status_code == 204


def test_excluir_ministerio_com_vinculo_e_409(client, db, world):
    headers = world.auth(world.admin)
    # Música tem equipe e presidente; Recepção tem equipe.
    assert client.delete(f"/api/ministries/{world.musica.id}", headers=headers).status_code == 409
    assert client.delete(f"/api/ministries/{world.recepcao.id}", headers=headers).status_code == 409
    vazio = Ministry(name="Vazio", slug="vazio", is_active=True)
    db.add(vazio)
    db.commit()
    assert client.delete(f"/api/ministries/{vazio.id}", headers=headers).status_code == 204
    so_programa = Ministry(name="Só Programa", slug="so-programa", is_active=True)
    db.add(so_programa)
    db.flush()
    db.add(ProgramPart(
        service_id=world.sabado.id, name="Abertura", ministry_id=so_programa.id,
        created_by=world.admin.id,
    ))
    db.commit()
    assert client.delete(
        f"/api/ministries/{so_programa.id}", headers=headers
    ).status_code == 409


def test_voluntario_inativo_nao_escala_nem_entra_no_programa(client, db, world):
    inativo = Volunteer(full_name="Inativo Teste", is_active=False)
    db.add(inativo)
    db.flush()
    db.add(MinistryVolunteer(ministry_id=world.musica.id, volunteer_id=inativo.id))
    db.commit()
    r = escalar(client, world, world.pres_musica, service=world.sabado,
                ministry=world.musica, volunteer=inativo, role="Violão")
    assert r.status_code == 400
    r = client.post(
        f"/api/services/{world.sabado.id}/program-parts",
        headers=world.auth(world.pres_escola),
        json={"name": "Oração", "volunteer_id": inativo.id},
    )
    assert r.status_code == 400


def test_copy_previous_pula_inativo_e_copia_ativo(client, db, world):
    inativo = Volunteer(full_name="Inativo Cópia", is_active=False)
    db.add(inativo)
    db.flush()
    db.add(MinistryVolunteer(ministry_id=world.musica.id, volunteer_id=inativo.id))
    db.commit()
    _assignment(db, world, service=world.sabado, ministry=world.musica,
                volunteer=world.voluntaria, role="Violão")
    _assignment(db, world, service=world.sabado, ministry=world.musica,
                volunteer=inativo, role="Baixo")
    r = client.post(
        "/api/assignments/copy-previous",
        headers=world.auth(world.pres_musica),
        json={"service_id": world.domingo.id, "ministry_id": world.musica.id},
    )
    assert r.status_code == 200
    assert r.json()["copied"] == 1
    assert r.json()["skipped"] == 1


def test_copy_previous_programa_sem_voluntario_inativo(client, db, world):
    inativo = Volunteer(full_name="Inativo Programa", is_active=False)
    db.add(inativo)
    db.flush()
    db.add(ProgramPart(
        service_id=world.sabado.id, name="Abertura", volunteer_id=inativo.id,
        created_by=world.admin.id,
    ))
    db.commit()
    r = client.post(
        "/api/assignments/copy-previous",
        headers=world.auth(world.pres_escola),
        json={
            "service_id": world.domingo.id, "ministry_id": world.escola.id,
            "include_assignments": False, "include_program": True,
        },
    )
    assert r.status_code == 200
    assert r.json()["program_copied"] == 1
    parts = client.get(
        f"/api/services/{world.domingo.id}/program-parts",
        headers=world.auth(world.admin),
    ).json()
    assert parts[0]["volunteer_id"] is None


def test_desvincular_remove_escala_futura_e_preserva_passado(client, db, world):
    hoje = date.today()
    servicos = {}
    for nome, delta in (("ontem", -1), ("hoje", 0), ("amanha", 1)):
        servico = ServiceEvent(
            title=nome, service_date=hoje + timedelta(days=delta),
            start_time=time(9, 0),
        )
        db.add(servico)
        servicos[nome] = servico
    db.commit()
    for servico in servicos.values():
        _assignment(db, world, service=servico, ministry=world.musica,
                    volunteer=world.voluntaria)
    r = client.delete(
        f"/api/ministries/{world.musica.id}/volunteers/{world.voluntaria.id}",
        headers=world.auth(world.pres_musica),
    )
    assert r.status_code == 204
    restantes = db.query(Assignment).filter(
        Assignment.ministry_id == world.musica.id,
        Assignment.volunteer_id == world.voluntaria.id,
    ).all()
    assert [a.service_id for a in restantes] == [servicos["ontem"].id]


def test_reorder_rejeita_duplicado(client, db, world):
    headers = world.auth(world.pres_escola)
    ids = []
    for nome in ("Abertura", "Louvor"):
        r = client.post(
            f"/api/services/{world.sabado.id}/program-parts",
            headers=headers, json={"name": nome},
        )
        ids.append(r.json()["id"])
    r = client.post(
        f"/api/services/{world.sabado.id}/program-parts/reorder",
        headers=headers, json={"ordered_ids": [ids[1], ids[0], ids[0]]},
    )
    assert r.status_code == 400
    r = client.post(
        f"/api/services/{world.sabado.id}/program-parts/reorder",
        headers=headers, json={"ordered_ids": [ids[1], ids[0]]},
    )
    assert r.status_code == 200
    assert [p["id"] for p in r.json()] == [ids[1], ids[0]]


def test_so_um_ministerio_coordenador(client, world):
    headers = world.auth(world.admin)
    r = client.post(
        "/api/ministries", headers=headers,
        json={"name": "Outro Coordenador", "is_coordinator": True},
    )
    assert r.status_code == 409
    r = client.put(
        f"/api/ministries/{world.recepcao.id}", headers=headers,
        json={"is_coordinator": True},
    )
    assert r.status_code == 409
    # Remarcar o próprio coordenador continua valendo.
    r = client.put(
        f"/api/ministries/{world.escola.id}", headers=headers,
        json={"is_coordinator": True},
    )
    assert r.status_code == 200


def test_daily_points_silo_e_zero(client, db, world):
    so_recepcao = Volunteer(full_name="Só Recepção")
    db.add(so_recepcao)
    db.flush()
    db.add(MinistryVolunteer(ministry_id=world.recepcao.id, volunteer_id=so_recepcao.id))
    db.commit()
    _assignment(db, world, service=world.sabado, ministry=world.musica,
                volunteer=world.voluntaria, role="Violão", points=1)
    _assignment(db, world, service=world.sabado_noite, ministry=world.recepcao,
                volunteer=world.voluntaria, role="Porta", points=2)
    # João só tem escala no domingo: no sábado aparece com 0.
    _assignment(db, world, service=world.domingo, ministry=world.musica,
                volunteer=world.voluntario, role="Violão", points=1)

    r = client.get(
        "/api/volunteers/daily-points",
        headers=world.auth(world.pres_musica), params={"date": "2027-01-02"},
    )
    assert r.status_code == 200
    pontos = {row["volunteer_id"]: row["total_points"] for row in r.json()}
    assert pontos == {world.voluntaria.id: 3, world.voluntario.id: 0}

    r = client.get(
        "/api/volunteers/daily-points",
        headers=world.auth(world.admin), params={"date": "2027-01-02"},
    )
    pontos = {row["volunteer_id"]: row["total_points"] for row in r.json()}
    assert pontos[so_recepcao.id] == 0
    assert pontos[world.voluntaria.id] == 3


def test_delete_assignment_alheio_igual_a_inexistente(client, db, world):
    alheia = _assignment(db, world, service=world.sabado, ministry=world.recepcao,
                         volunteer=world.voluntaria, role="Porta")
    headers = world.auth(world.pres_musica)
    r_alheia = client.delete(f"/api/assignments/{alheia.id}", headers=headers)
    r_inexistente = client.delete("/api/assignments/999999", headers=headers)
    assert r_alheia.status_code == r_inexistente.status_code == 404
    assert r_alheia.json() == r_inexistente.json()
    propria = _assignment(db, world, service=world.sabado, ministry=world.musica,
                          volunteer=world.voluntaria, role="Violão")
    assert client.delete(f"/api/assignments/{propria.id}", headers=headers).status_code == 204


def test_nao_ficar_sem_admin(client, db, world):
    headers = world.auth(world.admin)
    r = client.put(
        f"/api/users/{world.admin.id}", headers=headers,
        json={"role": "PRESIDENT", "ministry_id": world.musica.id},
    )
    assert r.status_code == 409
    r = client.put(
        f"/api/users/{world.admin.id}", headers=headers, json={"is_active": False}
    )
    assert r.status_code == 409
    outro = _user(db, "admin2@exemplo.com", UserRole.ADMIN)
    r = client.put(
        f"/api/users/{outro.id}", headers=headers, json={"role": "VOLUNTEER"}
    )
    assert r.status_code == 200
