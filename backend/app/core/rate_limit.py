"""Rate limit simples em memória para as rotas de login.

Janela deslizante de tentativas falhas por chave (IP + e-mail e teto
por IP no login por senha, só IP no login Google, usuário + IP na
troca de senha). Sem dependência nova: a produção é
uma instância única no Render, então um dicionário no processo basta.

Limitação conhecida: o contador vive na memória do processo — reinício
zera as contagens e, se um dia houver mais de uma instância, cada uma
conta separado (o limite efetivo multiplica). Para esse cenário, o
passo seria um armazenamento compartilhado (Redis/banco).
"""

import ipaddress
import os
import threading
import time
from collections import deque

from fastapi import Request

from app.core.config import settings

MAX_FAILURES = 10
# Teto por IP: pulverizar entre e-mails não escapa. Maior que o por conta, IP é dividido.
MAX_IP_FAILURES = 30
WINDOW_SECONDS = 15 * 60
_MAX_KEYS = 10_000

_lock = threading.Lock()
_failures: dict[str, deque[float]] = {}


def _prune(bucket: deque[float], now: float) -> None:
    while bucket and now - bucket[0] >= WINDOW_SECONDS:
        bucket.popleft()


def retry_after(key: str, max_failures: int = MAX_FAILURES) -> int | None:
    """Segundos até liberar a chave, ou None se ela pode tentar agora."""
    now = time.monotonic()
    with _lock:
        bucket = _failures.get(key)
        if not bucket:
            return None
        _prune(bucket, now)
        if not bucket:
            del _failures[key]
            return None
        if len(bucket) < max_failures:
            return None
        return max(1, int(WINDOW_SECONDS - (now - bucket[0])) + 1)


def record_failure(key: str) -> None:
    now = time.monotonic()
    with _lock:
        if key not in _failures and len(_failures) >= _MAX_KEYS:
            # Evicção nunca solta bucket bloqueado.
            removidas = 0
            for old_key in list(_failures):
                if removidas >= _MAX_KEYS // 10:
                    break
                _prune(_failures[old_key], now)
                if len(_failures[old_key]) < MAX_FAILURES:
                    del _failures[old_key]
                    removidas += 1
        bucket = _failures.setdefault(key, deque())
        _prune(bucket, now)
        bucket.append(now)


def reset(key: str) -> None:
    """Login com sucesso limpa o histórico de falhas da chave."""
    with _lock:
        _failures.pop(key, None)


def reset_all() -> None:
    """Só para os testes: zera todos os contadores."""
    with _lock:
        _failures.clear()


def _trust_proxy() -> bool:
    # RENDER=true é injetada pela plataforma; lá o processo só é
    # alcançável pelo proxy do Render, que acrescenta o IP real ao
    # X-Forwarded-For. Fora disso, só com a variável explícita.
    return settings.TRUST_PROXY_HEADERS or os.getenv("RENDER") == "true"


def client_ip(request: Request) -> str:
    """IP de quem chamou, sem aceitar forja trivial de X-Forwarded-For.

    Sem proxy confiável, vale o IP da conexão. Com proxy confiável,
    vale a ÚLTIMA entrada do X-Forwarded-For — a que o proxy mais
    próximo acrescentou; entradas anteriores podem ter sido forjadas
    pelo cliente e são ignoradas.
    """
    peer = request.client.host if request.client else "desconhecido"
    if not _trust_proxy():
        return peer
    forwarded = request.headers.get("x-forwarded-for", "")
    entries = [entry.strip() for entry in forwarded.split(",") if entry.strip()]
    if not entries:
        return peer
    candidate = entries[-1]
    try:
        ipaddress.ip_address(candidate)
    except ValueError:
        return peer
    return candidate


def is_https(request: Request) -> bool:
    """True se a requisição chegou por HTTPS (direto ou via proxy)."""
    if request.url.scheme == "https":
        return True
    if _trust_proxy():
        proto = request.headers.get("x-forwarded-proto", "")
        return proto.split(",")[-1].strip().lower() == "https"
    return False
