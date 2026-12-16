"""Cabeçalhos de segurança em todas as respostas.

A CSP foi desenhada para o frontend real, sem quebrar nada dele:

- script-src 'self' + accounts.google.com (script do Google Identity
  Services do login) + o hash do script inline do index.html que aplica
  o tema antes do React montar. Sem 'unsafe-inline'/'unsafe-eval' em
  script. Se o script de tema mudar, o hash precisa ser recalculado
  (sha256 do conteúdo exato entre <script> e </script>).
- style-src 'self' para a folha compilada (+ a folha que o GIS
  injeta, accounts.google.com/gsi/style); style-src-attr
  'unsafe-inline' porque o React usa atributos style dinâmicos
  (cor do ministério, escala da folha, véu/desfoque da foto). É o
  ponto mais aberto da política, restrito a atributos de estilo.
- img-src 'self' data: blob: — logos embutidas como data URI, foto de
  fundo da folha (data URI) e o SVG foreignObject/data URL do PNG.
- connect-src 'self' + accounts.google.com (fluxo OAuth do GIS).
- frame-src accounts.google.com (quadros que o GIS possa abrir);
  frame-ancestors 'none' + X-Frame-Options DENY: ninguém embute o
  sistema em iframe (clickjacking).
- object-src 'none', base-uri 'self', form-action 'self'.

HSTS só é enviado quando a requisição chegou por HTTPS (direto ou via
proxy confiável): em dev local http ele não faz sentido e poderia
travar o navegador do desenvolvedor.
"""

from fastapi import Request
from starlette.middleware.base import BaseHTTPMiddleware

from app.core.rate_limit import is_https

# sha256 do script inline de tema em frontend/index.html.
_THEME_SCRIPT_HASH = "'sha256-nUhtUe+PR7nCmaqzgFN5DK2ns2dxNny5WR1NOpVHJz8='"

CONTENT_SECURITY_POLICY = "; ".join(
    [
        "default-src 'self'",
        f"script-src 'self' https://accounts.google.com {_THEME_SCRIPT_HASH}",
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


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        response = await call_next(request)
        response.headers["Content-Security-Policy"] = CONTENT_SECURITY_POLICY
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = (
            "camera=(), microphone=(), geolocation=(), payment=()"
        )
        if is_https(request):
            response.headers["Strict-Transport-Security"] = (
                "max-age=31536000; includeSubDomains"
            )
        return response
