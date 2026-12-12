"""Verificação do ID token do Google (Google Identity Services).

Sem dependência nova: PyJWT (já usado nos tokens do sistema) valida a
assinatura RS256 contra o JWKS público do Google, com cache de chaves;
aqui conferimos ainda emissor, audiência, expiração (o PyJWT já valida
exp/aud) e e-mail verificado. Nada de aceitar token sem verificar.

Nos testes, os verificadores são substituídos (monkeypatch) por falsos,
sem rede. Também aceitamos access_token do botão customizado
(oauth2.initTokenClient), verificado via tokeninfo + userinfo.
"""

import json
import time
import urllib.parse
import urllib.request

import jwt
from jwt import PyJWKClient

GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs"
GOOGLE_ISSUERS = ("https://accounts.google.com", "accounts.google.com")

_jwk_client: PyJWKClient | None = None


class GoogleTokenError(Exception):
    """ID token ausente, inválido, expirado ou de outra audiência."""


def _client() -> PyJWKClient:
    global _jwk_client
    if _jwk_client is None:
        _jwk_client = PyJWKClient(GOOGLE_JWKS_URL, cache_keys=True, lifespan=3600)
    return _jwk_client


def verify_google_credential(credential: str, client_id: str) -> dict:
    """Valida o ID token e devolve as claims (sub, email, name, ...).

    Levanta GoogleTokenError para qualquer problema: assinatura, emissor,
    audiência, expiração ou e-mail não verificado.
    """
    if not client_id:
        raise GoogleTokenError("Login com Google não configurado.")
    try:
        signing_key = _client().get_signing_key_from_jwt(credential)
        claims = jwt.decode(
            credential,
            signing_key.key,
            algorithms=["RS256"],
            audience=client_id,
            options={"require": ["sub", "email", "exp", "iss", "aud"]},
        )
    except Exception as exc:  # PyJWT, rede do JWKS, formato etc.
        raise GoogleTokenError("Token do Google inválido ou expirado.") from exc

    if claims.get("iss") not in GOOGLE_ISSUERS:
        raise GoogleTokenError("Emissor do token não é o Google.")
    if claims.get("email_verified") is not True:
        raise GoogleTokenError("E-mail do Google não verificado.")
    if not claims.get("sub") or not claims.get("email"):
        raise GoogleTokenError("Token do Google sem identificação.")
    return claims


# --- Access token (fluxo do botão customizado, oauth2.initTokenClient) ---
# O front pede um access_token ao Google e manda para cá. Não confiamos no
# cliente: conferimos no tokeninfo se o token foi emitido para o NOSSO
# client_id (aud) e se não expirou, e buscamos a identidade no userinfo
# com o próprio token. urllib da stdlib, sem dependência nova.
# Nos testes, `_get_json` (ou a função inteira) é substituído por mock.

GOOGLE_TOKENINFO_URL = "https://oauth2.googleapis.com/tokeninfo"
GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo"


def _get_json(url: str, headers: dict | None = None) -> dict:
    request = urllib.request.Request(url, headers=headers or {})
    with urllib.request.urlopen(request, timeout=10) as response:
        return json.loads(response.read().decode("utf-8"))


def verify_google_access_token(access_token: str, client_id: str) -> dict:
    """Valida o access_token e devolve {sub, email, name, email_verified}.

    Levanta GoogleTokenError para token inválido/expirado, audiência de
    outro aplicativo ou e-mail não verificado.
    """
    if not client_id:
        raise GoogleTokenError("Login com Google não configurado.")
    if not access_token:
        raise GoogleTokenError("Token do Google ausente.")
    try:
        info = _get_json(
            GOOGLE_TOKENINFO_URL
            + "?"
            + urllib.parse.urlencode({"access_token": access_token})
        )
    except Exception as exc:
        raise GoogleTokenError("Token do Google inválido ou expirado.") from exc

    if info.get("aud") != client_id:
        raise GoogleTokenError("Token emitido para outro aplicativo.")
    try:
        exp = int(info.get("exp") or 0)
    except (TypeError, ValueError):
        exp = 0
    if exp <= int(time.time()):
        raise GoogleTokenError("Token do Google expirado.")

    try:
        profile = _get_json(
            GOOGLE_USERINFO_URL,
            headers={"Authorization": f"Bearer {access_token}"},
        )
    except Exception as exc:
        raise GoogleTokenError("Não foi possível ler o perfil do Google.") from exc

    verified = profile.get("email_verified")
    if verified is not True and str(verified).lower() != "true":
        raise GoogleTokenError("E-mail do Google não verificado.")
    if not profile.get("sub") or not profile.get("email"):
        raise GoogleTokenError("Perfil do Google sem identificação.")
    return profile
