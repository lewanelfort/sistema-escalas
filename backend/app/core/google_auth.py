"""Verificação do ID token do Google (Google Identity Services).

Sem dependência nova: PyJWT (já usado nos tokens do sistema) valida a
assinatura RS256 contra o JWKS público do Google, com cache de chaves;
aqui conferimos ainda emissor, audiência, expiração (o PyJWT já valida
exp/aud) e e-mail verificado. Nada de aceitar token sem verificar.

Nos testes, `verify_google_credential` é substituído (monkeypatch) por um
verificador falso, sem rede.
"""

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
