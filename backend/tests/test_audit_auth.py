"""Regressão da auditoria de 2026-12-19: auth, limites e validação.

Cobre os itens 4, 5, 7, 8, 9 e 10 e as suspeitas de Google, CSP,
cabeçalhos no 500, Cache-Control e presidente sem ministério.
"""

import time

import bcrypt
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.api.routes import auth as auth_routes
from app.core import google_auth, rate_limit
from app.core.config import settings
from app.core.security import create_access_token, verify_password
from app.main import MAX_BODY_BYTES, create_app
from app.models import User, UserRole
from app.schemas.schemas import (
    AssignmentCreate,
    ChangePasswordRequest,
    MinistryCreate,
    MinistryUpdate,
    ProgramPartCreate,
    ProgramPartUpdate,
    ServiceEventCreate,
    ServiceEventUpdate,
    UserCreate,
    UserUpdate,
    VolunteerCreate,
    VolunteerUpdate,
)


@pytest.fixture(autouse=True)
def _limpa_rate_limit():
    rate_limit.reset_all()
    yield
    rate_limit.reset_all()


@pytest.fixture()
def fast_verify(monkeypatch):
    """Sem custo de bcrypt: a senha certa é 'senha-certa'."""
    monkeypatch.setattr(
        auth_routes,
        "verify_password",
        lambda plain, hashed: plain == "senha-certa" and hashed == "hash",
    )
    monkeypatch.setattr(auth_routes, "verify_password_dummy", lambda plain: None)
    monkeypatch.setattr(auth_routes, "hash_password", lambda plain: "hash-novo")


def make_user(db, email="presidente@exemplo.com", role=UserRole.PRESIDENT,
              ministry_id=None, hashed="hash"):
    user = User(
        name="Usuário Teste", email=email, hashed_password=hashed,
        role=role, ministry_id=ministry_id,
    )
    db.add(user)
    db.commit()
    return user


def auth_header(user):
    token = create_access_token(
        subject=str(user.id), role=getattr(user.role, "value", user.role)
    )
    return {"Authorization": f"Bearer {token}"}


def login(client, email, password="errada"):
    return client.post(
        "/api/auth/login", json={"email": email, "password": password}
    )


# Item 4: teto por IP, evicção e bucket do Google.


def test_login_pulverizado_bate_no_teto_por_ip(client, fast_verify):
    for i in range(rate_limit.MAX_IP_FAILURES):
        assert login(client, f"alvo{i}@exemplo.com").status_code == 401
    # E-mail novo, mesmo IP: o teto por IP segura a pulverização.
    assert login(client, "outro@exemplo.com").status_code == 429


def test_eviccao_nao_descarta_bucket_bloqueado():
    for _ in range(rate_limit.MAX_FAILURES):
        rate_limit.record_failure("vitima")
    assert rate_limit.retry_after("vitima") is not None
    for i in range(10_001):
        rate_limit.record_failure(f"chave-{i}")
    assert rate_limit.retry_after("vitima") is not None


def test_google_sucesso_nao_zera_bucket_de_token_invalido(
    client, monkeypatch
):
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "cliente-teste")

    def fake_verify(token, client_id):
        if token != "bom":
            raise auth_routes.GoogleTokenError("inválido")
        return {
            "sub": "sub-novo", "email": "novo@exemplo.com",
            "name": "Novo", "email_verified": True,
        }

    monkeypatch.setattr(auth_routes, "verify_google_access_token", fake_verify)
    for _ in range(rate_limit.MAX_FAILURES - 1):
        response = client.post("/api/auth/google", json={"access_token": "ruim"})
        assert response.status_code == 401
    # Login legítimo (cai em pendente) continua funcionando.
    response = client.post("/api/auth/google", json={"access_token": "bom"})
    assert response.status_code == 200
    assert response.json()["status"] == "pending"
    # Mas não limpou o histórico: mais um inválido fecha o limite.
    response = client.post("/api/auth/google", json={"access_token": "ruim"})
    assert response.status_code == 401
    response = client.post("/api/auth/google", json={"access_token": "ruim"})
    assert response.status_code == 429


# Item 5: change-password com limite.


def test_change_password_tem_rate_limit(client, db, fast_verify):
    user = make_user(db, role=UserRole.ADMIN)
    headers = auth_header(user)
    for _ in range(rate_limit.MAX_FAILURES):
        response = client.post(
            "/api/auth/change-password", headers=headers,
            json={"current_password": "errada", "new_password": "nova-senha"},
        )
        assert response.status_code == 400
    response = client.post(
        "/api/auth/change-password", headers=headers,
        json={"current_password": "senha-certa", "new_password": "nova-senha"},
    )
    assert response.status_code == 429


def test_change_password_certo_antes_do_limite_funciona(
    client, db, fast_verify
):
    user = make_user(db, role=UserRole.ADMIN)
    headers = auth_header(user)
    for _ in range(rate_limit.MAX_FAILURES - 1):
        client.post(
            "/api/auth/change-password", headers=headers,
            json={"current_password": "errada", "new_password": "nova-senha"},
        )
    response = client.post(
        "/api/auth/change-password", headers=headers,
        json={"current_password": "senha-certa", "new_password": "nova-senha"},
    )
    assert response.status_code == 200


# Item 7: tetos de texto e de corpo.


def test_corpo_acima_do_teto_e_413_com_cabecalhos(client):
    response = client.post(
        "/api/auth/login",
        content=b"x" * (MAX_BODY_BYTES + 1),
        headers={"content-type": "application/json"},
    )
    assert response.status_code == 413
    assert response.headers["cache-control"] == "no-store"
    assert "content-security-policy" in response.headers


def test_logo_de_400k_continua_passando(client, world):
    prefix = "data:image/png;base64,"
    logo = prefix + "A" * (400_000 - len(prefix))
    response = client.post(
        "/api/ministries", headers=world.auth(world.admin),
        json={"name": "Ministério Logo", "logo_data_url": logo},
    )
    assert response.status_code == 201


def test_textos_livres_tem_teto():
    with pytest.raises(ValidationError):
        VolunteerCreate(full_name="Ana", notes="x" * 1001)
    with pytest.raises(ValidationError):
        MinistryCreate(name="Música", description="x" * 2001)
    with pytest.raises(ValidationError):
        ServiceEventCreate(
            title="Culto", service_date="2027-01-02", start_time="09:00",
            notes="x" * 1001,
        )
    assert VolunteerCreate(full_name="Ana", notes="   ").notes is None


# Item 8: e-mail normalizado.


def test_criar_usuario_normaliza_email_e_recusa_duplicado(client, world):
    headers = world.auth(world.admin)
    body = {
        "name": "Presidente", "email": "  PM@EX.COM ",
        "password": "senha-boa", "role": "ADMIN",
    }
    response = client.post("/api/users", headers=headers, json=body)
    assert response.status_code == 201
    assert response.json()["email"] == "pm@ex.com"
    response = client.post(
        "/api/users", headers=headers, json={**body, "email": "pm@ex.com"}
    )
    assert response.status_code == 409
    response = client.post(
        "/api/users", headers=headers, json={**body, "email": "nao-e-email"}
    )
    assert response.status_code == 422


def test_login_acha_conta_antiga_com_maiusculas(client, db, fast_verify):
    make_user(db, email="Legado@EX.com")
    response = login(client, "  legado@ex.com ", password="senha-certa")
    assert response.status_code == 200


def test_google_vincula_conta_antiga_com_maiusculas(
    client, db, monkeypatch
):
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "cliente-teste")
    user = make_user(db, email="LEGADO2@EX.com", hashed=None)
    monkeypatch.setattr(
        auth_routes, "verify_google_access_token",
        lambda token, client_id: {
            "sub": "sub-legado", "email": "legado2@ex.com",
            "name": "Legado", "email_verified": True,
        },
    )
    response = client.post("/api/auth/google", json={"access_token": "bom"})
    assert response.status_code == 200
    assert response.json()["status"] == "approved"
    db.refresh(user)
    assert user.google_sub == "sub-legado"
    assert db.query(User).count() == 1


# Item 9: senha de no máximo 72 bytes, sem quebrar conta antiga.


def test_senha_nova_acima_de_72_bytes_e_recusada():
    with pytest.raises(ValidationError, match="72 bytes"):
        UserCreate(
            name="Ana", email="ana@ex.com", password="a" * 73, role="ADMIN"
        )
    # Acento conta mais de um byte: 37 letras viram 74 bytes.
    with pytest.raises(ValidationError, match="72 bytes"):
        ChangePasswordRequest(
            current_password="atual", new_password="á" * 37
        )
    ok = ChangePasswordRequest(
        current_password="atual", new_password="á" * 36
    )
    assert ok.new_password == "á" * 36


def test_conta_antiga_com_senha_longa_continua_entrando(client, db):
    longa = "a" * 100
    hashed = bcrypt.hashpw(longa.encode(), bcrypt.gensalt()).decode()
    assert verify_password(longa, hashed)
    make_user(db, email="longa@ex.com", hashed=hashed)
    assert login(client, "longa@ex.com", password=longa).status_code == 200


# Item 10: null explícito, branco e tamanho da coluna.


def test_null_explicito_em_obrigatorio_e_422():
    for make in (
        lambda: UserUpdate(name=None),
        lambda: UserUpdate(email=None),
        lambda: UserUpdate(password=None),
        lambda: UserUpdate(role=None),
        lambda: UserUpdate(is_active=None),
        lambda: MinistryUpdate(name=None),
        lambda: MinistryUpdate(color_hex=None),
        lambda: VolunteerUpdate(full_name=None),
        lambda: ServiceEventUpdate(title=None),
        lambda: ServiceEventUpdate(service_date=None),
        lambda: ProgramPartUpdate(name=None),
    ):
        with pytest.raises(ValidationError):
            make()
    # Omitido segue valendo como "não mexer" e limpar nota continua.
    assert UserUpdate().model_dump(exclude_unset=True) == {}
    assert VolunteerUpdate(notes=None).notes is None


def test_null_explicito_na_api_e_422_nao_500(client, world):
    headers = world.auth(world.admin)
    response = client.put(
        f"/api/users/{world.pres_musica.id}", headers=headers,
        json={"password": None},
    )
    assert response.status_code == 422
    response = client.put(
        f"/api/ministries/{world.musica.id}", headers=headers,
        json={"name": None},
    )
    assert response.status_code == 422


def test_nome_em_branco_e_422_e_nome_e_aparado():
    for make in (
        lambda: VolunteerCreate(full_name="   "),
        lambda: MinistryCreate(name="  "),
        lambda: ProgramPartCreate(name=" "),
        lambda: AssignmentCreate(
            service_id=1, ministry_id=1, volunteer_id=1,
            role_name="   ", points=1,
        ),
    ):
        with pytest.raises(ValidationError):
            make()
    assert VolunteerCreate(full_name="  Ana Souza  ").full_name == "Ana Souza"


def test_tamanhos_iguais_aos_das_colunas():
    for make in (
        lambda: UserCreate(
            name="x" * 121, email="a@ex.com", password="senha-boa",
            role="ADMIN",
        ),
        lambda: MinistryCreate(name="x" * 101),
        lambda: VolunteerCreate(full_name="x" * 151),
        lambda: ServiceEventCreate(
            title="x" * 151, service_date="2027-01-02", start_time="09:00"
        ),
        lambda: AssignmentCreate(
            service_id=1, ministry_id=1, volunteer_id=1,
            role_name="x" * 101, points=1,
        ),
        lambda: ProgramPartCreate(name="x" * 121),
        lambda: ProgramPartCreate(name="Abertura", notes="x" * 256),
    ):
        with pytest.raises(ValidationError):
            make()


# Google: iss, azp e escopo quando presentes.


def _fake_google(monkeypatch, info_extra=None, profile_extra=None):
    info = {
        "aud": "cliente-teste", "exp": int(time.time()) + 600,
        "scope": (
            "openid https://www.googleapis.com/auth/userinfo.email "
            "https://www.googleapis.com/auth/userinfo.profile"
        ),
    }
    info.update(info_extra or {})
    profile = {
        "sub": "sub-1", "email": "ana@ex.com", "email_verified": True,
    }
    profile.update(profile_extra or {})

    def fake_get_json(url, headers=None):
        return info if "tokeninfo" in url else profile

    monkeypatch.setattr(google_auth, "_get_json", fake_get_json)


def test_google_fluxo_atual_sem_iss_azp_continua(monkeypatch):
    _fake_google(monkeypatch)
    claims = google_auth.verify_google_access_token("token", "cliente-teste")
    assert claims["email"] == "ana@ex.com"
    # Sem scope no tokeninfo também não quebra o fluxo atual.
    _fake_google(monkeypatch, info_extra={"scope": None})
    assert google_auth.verify_google_access_token("token", "cliente-teste")


@pytest.mark.parametrize(
    "info_extra",
    [
        {"iss": "https://outro.example.com"},
        {"azp": "outro-cliente"},
        {"scope": "openid https://www.googleapis.com/auth/userinfo.profile"},
        {"scope": "https://www.googleapis.com/auth/userinfo.email"},
    ],
)
def test_google_recusa_iss_azp_e_escopo_errados(monkeypatch, info_extra):
    _fake_google(monkeypatch, info_extra=info_extra)
    with pytest.raises(google_auth.GoogleTokenError):
        google_auth.verify_google_access_token("token", "cliente-teste")


def test_google_aceita_iss_e_azp_certos(monkeypatch):
    _fake_google(
        monkeypatch,
        info_extra={
            "iss": "https://accounts.google.com", "azp": "cliente-teste",
        },
    )
    assert google_auth.verify_google_access_token("token", "cliente-teste")


# CSP, Cache-Control e cabeçalhos no 500.


def test_csp_estreita_script_do_google_e_api_sem_cache(client):
    response = client.get("/api/health")
    csp = response.headers["content-security-policy"]
    script_src = next(p for p in csp.split(";") if "script-src" in p)
    assert "https://accounts.google.com/gsi/" in script_src
    assert "https://accounts.google.com " not in script_src + " "
    assert response.headers["cache-control"] == "no-store"


def test_erro_500_tem_cabecalhos_e_corpo_generico():
    app = create_app()

    @app.get("/api/boom")
    def boom():
        raise RuntimeError("detalhe interno que nao pode vazar")

    boom_client = TestClient(app, raise_server_exceptions=False)
    response = boom_client.get("/api/boom")
    assert response.status_code == 500
    assert "detalhe interno" not in response.text
    assert "content-security-policy" in response.headers
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["cache-control"] == "no-store"


# Presidente sem ministério barrado no centro, sem quebrar os outros.


def test_presidente_sem_ministerio_e_barrado(client, db, world):
    orfao = make_user(db, email="orfao@exemplo.com", ministry_id=None)
    headers = auth_header(orfao)
    assert client.get("/api/assignments", headers=headers).status_code == 403
    assert client.get("/api/volunteers", headers=headers).status_code == 403
    # Admin, coordenadora e presidente com ministério seguem normais.
    assert client.get(
        "/api/assignments", headers=world.auth(world.admin)
    ).status_code == 200
    assert client.get(
        "/api/assignments", headers=world.auth(world.pres_escola)
    ).status_code == 200
    assert client.get(
        "/api/assignments", headers=world.auth(world.pres_musica)
    ).status_code == 200
