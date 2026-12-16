"""Regras centrais da escala: pontos, conflito, função e permissões."""

from tests.conftest import escalar


def test_limite_diario_de_tres_pontos(client, world):
    r = escalar(client, world, world.pres_musica, service=world.sabado,
                ministry=world.musica, volunteer=world.voluntaria,
                role="Violão", points=2)
    assert r.status_code == 201
    # Outro culto no mesmo dia: 2 + 1 = 3, ainda cabe.
    r = escalar(client, world, world.pres_musica, service=world.sabado_noite,
                ministry=world.musica, volunteer=world.voluntaria,
                role="Violão", points=1)
    assert r.status_code == 201
    # Mais 1 ponto no mesmo dia estoura o limite.
    r = escalar(client, world, world.admin, service=world.sabado_noite,
                ministry=world.recepcao, volunteer=world.voluntaria,
                role="Porta", points=1)
    assert r.status_code == 409
    assert "Limite diário de 3 pontos" in r.json()["detail"]


def test_pontos_nao_acumulam_entre_dias(client, world):
    r = escalar(client, world, world.pres_musica, service=world.sabado,
                ministry=world.musica, volunteer=world.voluntaria,
                role="Violão", points=3)
    assert r.status_code == 201
    r = escalar(client, world, world.pres_musica, service=world.domingo,
                ministry=world.musica, volunteer=world.voluntaria,
                role="Violão", points=3)
    assert r.status_code == 201


def test_conflito_avisa_mas_nao_bloqueia(client, world):
    r = escalar(client, world, world.admin, service=world.sabado,
                ministry=world.recepcao, volunteer=world.voluntaria,
                role="Porta", points=1)
    assert r.status_code == 201
    assert r.json()["conflicts"] == []

    # Pré-checagem: já aparece onde mais a pessoa serve neste culto.
    r = client.get(
        "/api/assignments/conflicts",
        headers=world.auth(world.pres_musica),
        params={"service_id": world.sabado.id,
                "volunteer_id": world.voluntaria.id,
                "ministry_id": world.musica.id},
    )
    assert r.status_code == 200
    assert r.json() == [{
        "ministry_id": world.recepcao.id,
        "ministry_name": "Recepção",
        "role_name": "Porta",
    }]

    # Escalar mesmo assim funciona (201) e a resposta traz o conflito,
    # só com ministério/função, sem telefone.
    r = escalar(client, world, world.pres_musica, service=world.sabado,
                ministry=world.musica, volunteer=world.voluntaria,
                role="Violão", points=1)
    assert r.status_code == 201
    assert r.json()["conflicts"][0]["ministry_name"] == "Recepção"
    assert "phone" not in str(r.json()["conflicts"])


def test_funcao_normalizada_para_grafia_canonica(client, world):
    r = escalar(client, world, world.pres_musica, service=world.sabado,
                ministry=world.musica, volunteer=world.voluntaria,
                role="Violão", points=1)
    assert r.status_code == 201
    # "violao" (sem acento/caixa) entra na grafia já usada no ministério.
    r = escalar(client, world, world.pres_musica, service=world.sabado,
                ministry=world.musica, volunteer=world.voluntario,
                role="violao", points=1)
    assert r.status_code == 201
    assert r.json()["role_name"] == "Violão"

    # A sugestão agrupa as grafias numa função só, com a contagem total.
    r = client.get(
        "/api/assignments/roles",
        headers=world.auth(world.pres_musica),
        params={"ministry_id": world.musica.id},
    )
    assert r.status_code == 200
    assert r.json() == [{"role_name": "Violão", "uses": 2}]


def test_presidente_comum_restrito_ao_proprio_ministerio(client, world):
    r = escalar(client, world, world.pres_musica, service=world.sabado,
                ministry=world.recepcao, volunteer=world.voluntaria,
                role="Porta", points=1)
    assert r.status_code == 403


def test_coordenadora_escala_em_qualquer_ministerio_ativo(client, world):
    r = escalar(client, world, world.pres_escola, service=world.sabado,
                ministry=world.recepcao, volunteer=world.voluntaria,
                role="Porta", points=1)
    assert r.status_code == 201
    r = escalar(client, world, world.pres_escola, service=world.sabado,
                ministry=world.musica, volunteer=world.voluntaria,
                role="Violão", points=1)
    assert r.status_code == 201


def test_ministerio_inativo_recusado(client, world):
    for user in (world.admin, world.pres_escola):
        r = escalar(client, world, user, service=world.sabado,
                    ministry=world.inativo, volunteer=world.voluntaria,
                    role="Apoio", points=1)
        assert r.status_code == 400
        assert "inativo" in r.json()["detail"]


def test_voluntario_precisa_estar_vinculado_ao_ministerio(client, world):
    # João Pedro só está vinculado à Música.
    r = escalar(client, world, world.admin, service=world.sabado,
                ministry=world.recepcao, volunteer=world.voluntario,
                role="Porta", points=1)
    assert r.status_code == 400


def test_listagem_respeita_silo_do_presidente(client, world):
    # Escala nos dois ministérios; a presidente da Música só vê a dela,
    # mesmo sem filtro, e pedir a Recepção é 403 (telefone não vaza).
    assert escalar(client, world, world.admin, service=world.sabado,
                   ministry=world.musica, volunteer=world.voluntaria,
                   role="Violão").status_code == 201
    assert escalar(client, world, world.admin, service=world.sabado,
                   ministry=world.recepcao, volunteer=world.voluntaria,
                   role="Recepção").status_code == 201

    sem_filtro = client.get(
        "/api/assignments", headers=world.auth(world.pres_musica)
    )
    assert sem_filtro.status_code == 200
    assert [a["ministry"]["id"] for a in sem_filtro.json()] == [world.musica.id]

    alheio = client.get(
        "/api/assignments",
        params={"ministry_id": world.recepcao.id},
        headers=world.auth(world.pres_musica),
    )
    assert alheio.status_code == 403


def test_listagem_admin_e_coordenadora_veem_todos(client, world):
    assert escalar(client, world, world.admin, service=world.sabado,
                   ministry=world.recepcao, volunteer=world.voluntaria,
                   role="Recepção").status_code == 201
    for user in (world.admin, world.pres_escola):
        r = client.get("/api/assignments", headers=world.auth(user))
        assert r.status_code == 200
        assert [a["ministry"]["id"] for a in r.json()] == [world.recepcao.id]
