"""Cabeçalhos de segurança em todas as respostas.

A CSP foi desenhada para o frontend real, sem quebrar nada dele:

- script-src 'self' + accounts.google.com/gsi/ (só o caminho do
  Google Identity Services, que carrega /gsi/client; a barra no fim
  faz a CSP casar o prefixo) + o hash do script inline do index.html,
  que aplica o tema antes do React montar. Sem 'unsafe-inline' nem
  'unsafe-eval' em script. Se o script mudar, o hash é recalculado
  (sha256 do conteúdo exato entre <script> e </script>).
- style-src 'self' para a folha compilada (+ a folha que o GIS
  injeta, accounts.google.com/gsi/style); style-src-attr
  'unsafe-inline' porque o React usa atributos style dinâmicos
  (cor do ministério, escala da folha, véu/desfoque da foto). É o
  ponto mais aberto da política, restrito a atributos de estilo.
- img-src 'self' data: blob: — logos embutidas como data URI, foto de
  fundo da folha (data URI) e o SVG foreignObject/data URL do PNG.
- connect-src 'self' + accounts.google.com (fluxo OAuth do GIS, que
  chama caminhos fora de /gsi/; estreitar aqui quebraria o login).
- frame-src accounts.google.com (quadros que o GIS possa abrir);
  frame-ancestors 'none' + X-Frame-Options DENY: ninguém embute o
  sistema em iframe (clickjacking).
- object-src 'none', base-uri 'self', form-action 'self'.

HSTS só é enviado quando a requisição chegou por HTTPS (direto ou via
proxy confiável): em dev local http ele não faz sentido e poderia
travar o navegador do desenvolvedor.

Resposta de /api leva Cache-Control: no-store: é dado de escala e de
pessoa, não pode ficar guardado em cache de navegador ou proxy.
"""

from fastapi import Request
from starlette.middleware.base import BaseHTTPMiddleware

from app.core.rate_limit import is_https

# sha256 do script inline de tema em frontend/index.html.
_THEME_SCRIPT_HASH = "'sha256-nUhtUe+PR7nCmaqzgFN5DK2ns2dxNny5WR1NOpVHJz8='"

CONTENT_SECURITY_POLICY = "; ".join(
    [
        "default-src 'self'",
        f"script-src 'self' https://accounts.google.com/gsi/ {_THEME_SCRIPT_HASH}",
        "style-src 'self' https://accounts.google.com/gsi/style",
        "style-src-attr 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "font-src 'self' data:",
        "connect-src 'self' https://accounts.google.com",
        "frame-src https://accounts.google.com",
        "frame-ancestors 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "object-src 'none'",
        "worker-src 'self' blob:",
        "manifest-src 'self'",
    ]
)


def apply_security_headers(request: Request, response) -> None:
    """Põe os cabeçalhos na resposta. O erro 500 usa a mesma função:
    ele nasce fora deste middleware e sairia sem cabeçalho nenhum."""
    response.headers["Content-Security-Policy"] = CONTENT_SECURITY_POLICY
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = (
        "camera=(), microphone=(), geolocation=(), payment=()"
    )
    if request.url.path == "/api" or request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    if is_https(request):
        response.headers["Strict-Transport-Security"] = (
            "max-age=31536000; includeSubDomains"
        )


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        response = await call_next(request)
        apply_security_headers(request, response)
        return response
