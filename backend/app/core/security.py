from datetime import datetime, timedelta, timezone
from typing import Any

import bcrypt
import jwt

from app.core.config import settings




class InvalidTokenError(Exception):
    """Token JWT ausente, malformado, expirado ou com assinatura invalida."""


# Bcrypt ignora depois de 72 bytes; senha nova maior é recusada.
MAX_PASSWORD_BYTES = 72


def hash_password(plain_password: str) -> str:
    if len(plain_password.encode()) > MAX_PASSWORD_BYTES:
        raise ValueError(
            "A senha pode ter no máximo 72 bytes. "
            "Letras com acento contam como mais de um byte."
        )
    return bcrypt.hashpw(plain_password.encode(), bcrypt.gensalt()).decode()


def verify_password(plain_password: str, hashed_password: str | None) -> bool:
    if not hashed_password:
        return False
    try:
        # Corta nos 72 bytes que o bcrypt sempre usou.
        return bcrypt.checkpw(
            plain_password.encode()[:MAX_PASSWORD_BYTES],
            hashed_password.encode(),
        )
    except ValueError:
        return False


# Hash bcrypt de um valor aleatório descartado, só para equalizar o tempo
# de resposta do login quando o e-mail não existe (ou a conta é só-Google):
# sem ele, a resposta rápida entregaria que não há senha para conferir
# (enumeração de contas pelo relógio).
_DUMMY_HASH = "$2b$12$k51dg0IFv/c7Jp6..wUXHeCf2kCfI0JcIyRys8QPdMaTzj5HPm1Hi"


def verify_password_dummy(plain_password: str) -> None:
    """Gasta o mesmo tempo de uma verificação real, sem aprovar ninguém."""
    bcrypt.checkpw(
        plain_password.encode()[:MAX_PASSWORD_BYTES], _DUMMY_HASH.encode()
    )


def create_access_token(subject: str, role: str) -> str:
    """Gera um JWT. 'subject' deve ser o id do usuario como string."""
    now = datetime.now(timezone.utc)
    payload: dict[str, Any] = {
        "sub": subject,
        "role": role,
        "iat": now,
        "exp": now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def decode_access_token(token: str) -> dict[str, Any]:
    """Valida o JWT e devolve o payload. Levanta InvalidTokenError se invalido."""
    try:
        return jwt.decode(
            token,
            settings.SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
        )
    except jwt.PyJWTError as exc:
        raise InvalidTokenError(str(exc)) from exc

