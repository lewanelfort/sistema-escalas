"""Blindagem: docs fechados, rate limit, headers e anti-enumeração."""

from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.api.routes import auth as auth_routes
from app.core import rate_limit
from app.core.config import settings
from app.main import create_app
from app.models import User, UserRole


@pytest.fixture(autouse=True)
def _limpa_rate_limit():
    rate_limit.reset_all()
    yield
    rate_limit.reset_all()


@pytest.fixture()
def login_user(db):
    user = User(
        name="Presidente",
        email="presidente@exemplo.com",
        hashed_password="hash-de-teste",
        role=UserRole.PRESIDENT,
    )
    db.add(user)
    db.commit()
    return user


@pytest.fixture()
def fast_verify(monkeypatch):
    """Evita o custo do bcrypt: a senha certa é 'senha-certa'."""
    monkeypatch.setattr(
        auth_routes,
        "verify_password",
        lambda plain, hashed: plain == "senha-certa" and hashed == "hash-de-teste",
    )
    dummy_calls = []
    monkeypatch.setattr(
        auth_routes,
        "verify_password_dummy",
        lambda plain: dummy_calls.append(plain),
    )
    return dummy_calls


def tentar_login(client, email="presidente@exemplo.com", password="errada", **kw):
    return client.post(
        "/api/auth/login", json={"email": email, "password": password}, **kw
    )


# --- Docs da API -------------------------------------------------------


def test_docs_fechados_por_padrao(client):
    for path in ("/docs", "/redoc", "/openapi.json"):
        assert client.get(path).status_code == 404


def test_docs_abertos_com_env(monkeypatch):
    monkeypatch.setattr(settings, "ENABLE_API_DOCS", True)
    docs_client = TestClient(create_app())
    assert docs_client.get("/docs").status_code == 200
    assert docs_client.get("/openapi.json").status_code == 200


# --- Headers de segurança ----------------------------------------------


def test_headers_de_seguranca(client):
    response = client.get("/api/health")
    csp = response.headers["content-security-policy"]
    assert "default-src 'self'" in csp
    assert "frame-ancestors 'none'" in csp
    assert "object-src 'none'" in csp
    # Script sem unsafe-inline/unsafe-eval; Google liberado para o GIS.
    script_src = next(p for p in csp.split(";") if "script-src" in p)
    assert "unsafe-inline" not in script_src
    assert "unsafe-eval" not in csp
    assert "https://accounts.google.com" in script_src
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert "referrer-policy" in response.headers
    assert "permissions-policy" in response.headers
    # HTTP local: sem HSTS (ele só faz sentido atrás de HTTPS).
    assert "strict-transport-security" not in response.headers


def test_hsts_atras_de_https(client):
    response = client.get(
        "/api/health", headers={"x-forwarded-proto": "https"}
    )
    # Sem proxy confiável, o cabeçalho forjado não liga o HSTS.
    assert "strict-transport-security" not in response.headers

    https_client = TestClient(
        create_app(), base_url="https://testserver"
    )
    response = https_client.get("/api/health")
    assert "max-age=31536000" in response.headers["strict-transport-security"]


# --- Enumeração ---------------------------------------------------------


def test_login_indistinguivel(client, db, login_user, fast_verify):
    google_only = User(
        name="Só Google",
        email="google@exemplo.com",
        hashed_password=None,
        google_sub="sub-123",
        role=UserRole.PRESIDENT,
    )
    db.add(google_only)
    db.commit()

    inexistente = tentar_login(client, email="ninguem@exemplo.com")
    senha_errada = tentar_login(client)
    conta_google = tentar_login(client, email="google@exemplo.com")

    for response in (inexistente, senha_errada, conta_google):
        assert response.status_code == 401
        assert response.json() == {"detail": "E-mail ou senha incorretos."}
    # E-mail inexistente e conta só-Google pagam a verificação dummy,
    # para o tempo de resposta não entregar a diferença.
    assert len(fast_verify) == 2


# --- Rate limit ----------------------------------------------------------


def test_rate_limit_dispara_429(client, login_user, fast_verify):
    for _ in range(rate_limit.MAX_FAILURES):
        assert tentar_login(client).status_code == 401
    blocked = tentar_login(client, password="senha-certa")
    assert blocked.status_code == 429
    assert int(blocked.headers["retry-after"]) > 0
    assert "Muitas tentativas" in blocked.json()["detail"]


def test_sucesso_reseta_rate_limit(client, login_user, fast_verify):
    for _ in range(rate_limit.MAX_FAILURES - 1):
        assert tentar_login(client).status_code == 401
    assert tentar_login(client, password="senha-certa").status_code == 200
    # Contador zerado: outras 9 falhas não bloqueiam, e o login certo
    # continua entrando.
    for _ in range(rate_limit.MAX_FAILURES - 1):
        assert tentar_login(client).status_code == 401
    assert tentar_login(client, password="senha-certa").status_code == 200


def test_rate_limit_por_email_nao_trava_outra_conta(
    client, login_user, fast_verify
):
    for _ in range(rate_limit.MAX_FAILURES):
        tentar_login(client, email="alvo@exemplo.com")
    assert tentar_login(client, email="alvo@exemplo.com").status_code == 429
    # Outra conta, do mesmo IP, segue tentando normalmente.
    assert tentar_login(client).status_code == 401


def test_x_forwarded_for_forjado_nao_escapa_sem_proxy_confiavel(
    client, login_user, fast_verify
):
    for i in range(rate_limit.MAX_FAILURES):
        response = tentar_login(
            client, headers={"x-forwarded-for": f"203.0.113.{i}"}
        )
        assert response.status_code == 401
    # Trocar o X-Forwarded-For não muda a chave: vale o IP da conexão.
    response = tentar_login(
        client, headers={"x-forwarded-for": "198.51.100.99"}
    )
    assert response.status_code == 429


def _fake_request(peer="10.0.0.1", forwarded=None):
    headers = {}
    if forwarded:
        headers["x-forwarded-for"] = forwarded
    return SimpleNamespace(
        client=SimpleNamespace(host=peer),
        headers=headers,
        url=SimpleNamespace(scheme="http"),
    )


def test_client_ip_com_proxy_confiavel_usa_ultima_entrada(monkeypatch):
    monkeypatch.setattr(settings, "TRUST_PROXY_HEADERS", True)
    # Primeira entrada forjada pelo cliente, última acrescentada pelo proxy.
    request = _fake_request(forwarded="1.2.3.4, 203.0.113.7")
    assert rate_limit.client_ip(request) == "203.0.113.7"
    # Entrada inválida cai para o IP da conexão.
    request = _fake_request(forwarded="nao-e-ip")
    assert rate_limit.client_ip(request) == "10.0.0.1"


def test_client_ip_sem_proxy_confiavel_ignora_forwarded(monkeypatch):
    monkeypatch.setattr(settings, "TRUST_PROXY_HEADERS", False)
    monkeypatch.delenv("RENDER", raising=False)
    request = _fake_request(forwarded="203.0.113.7")
    assert rate_limit.client_ip(request) == "10.0.0.1"
