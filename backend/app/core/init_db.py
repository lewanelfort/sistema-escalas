"""Inicialização do banco na subida do serviço.

Cria as tabelas que ainda não existem (create_all é idempotente) e roda o
seed. Nesta fase isso substitui uma ferramenta formal de migração
(Alembic): funciona para banco novo e reinícios, mas NÃO altera tabelas
já existentes quando o modelo muda — nesse caso será preciso migração
manual ou adotar o Alembic.
"""

import logging
import time

from sqlalchemy import text
from sqlalchemy.exc import OperationalError

from app import models  # noqa: F401  (registra os modelos no metadata)
from app.core.database import Base, SessionLocal, engine
from app.seed import seed_database

logger = logging.getLogger(__name__)


def init_db(retries: int = 5, delay_seconds: float = 2.0) -> None:
    """Cria tabelas e seed, tolerando o banco ainda acordando (Neon/Render)."""
    last_error: Exception | None = None
    for attempt in range(1, retries + 1):
        try:
            Base.metadata.create_all(bind=engine)
            # Telefone virou opcional: bancos criados antes têm NOT NULL.
            # DROP NOT NULL é idempotente no PostgreSQL.
            if engine.dialect.name == "postgresql":
                with engine.begin() as conn:
                    conn.execute(
                        text("ALTER TABLE volunteers ALTER COLUMN phone DROP NOT NULL")
                    )
            with SessionLocal() as db:
                seed_database(db)
            logger.info("Banco inicializado (tabelas + seed).")
            return
        except OperationalError as exc:  # banco ainda não respondeu
            last_error = exc
            logger.warning(
                "Banco indisponível na tentativa %s/%s; tentando de novo...",
                attempt,
                retries,
            )
            time.sleep(delay_seconds)
    raise RuntimeError(
        "Não foi possível conectar ao banco de dados. Confira DATABASE_URL."
    ) from last_error
