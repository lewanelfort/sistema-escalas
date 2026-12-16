"""Verificação do access_token do Google (botão customizado).

O front pede um access_token ao Google (oauth2.initTokenClient) e
manda para cá. Não confiamos no cliente: conferimos no tokeninfo se
o token foi emitido para o NOSSO client_id (aud) e se não expirou, e
buscamos a identidade no userinfo com o próprio token. urllib da
stdlib, sem dependência nova. Nos testes, `_get_json` (ou a função
inteira) é substituído por mock.
"""

import json
import time
import urllib.parse
import urllib.request


class GoogleTokenError(Exception):
    """Token do Google ausente, inválido, expirado ou de outra audiência."""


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
