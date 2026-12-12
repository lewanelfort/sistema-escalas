"""Inicialização do banco na subida do serviço.

Cria as tabelas que ainda não existem (create_all é idempotente), aplica
migrações aditivas idempotentes em tabelas já existentes (colunas novas
do login com Google, telefone opcional) e roda o seed. Nesta fase isso
substitui uma ferramenta formal de migração (Alembic): mudanças que não
sejam aditivas (renomear/remover coluna, mudar tipo) ainda exigem
migração manual ou adotar o Alembic. Reiniciar nunca apaga nem duplica.
"""

import logging
import time

from sqlalchemy import inspect, text
from sqlalchemy.exc import OperationalError

from app import models  # noqa: F401  (registra os modelos no metadata)
from app.core.database import Base, SessionLocal, engine
from app.seed import seed_database

logger = logging.getLogger(__name__)


def _migrate_existing_tables() -> None:
    """Adiciona colunas que faltam em bancos criados por versões antigas.

    Idempotente em PostgreSQL e SQLite: inspeciona as colunas atuais e só
    executa o que falta. Usuários existentes nascem APPROVED (já tinham
    acesso); conta só-Google precisa de hashed_password nullable, o que
    no PostgreSQL é um DROP NOT NULL idempotente.
    """
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())
    with engine.begin() as conn:
        if "users" in tables:
            columns = {c["name"] for c in inspector.get_columns("users")}
            if "google_sub" not in columns:
                conn.execute(
                    text("ALTER TABLE users ADD COLUMN google_sub VARCHAR(255)")
                )
            if "status" not in columns:
                conn.execute(
                    text(
                        "ALTER TABLE users ADD COLUMN status VARCHAR(20) "
                        "NOT NULL DEFAULT 'APPROVED'"
                    )
                )
            conn.execute(
                text(
                    "CREATE UNIQUE INDEX IF NOT EXISTS ix_users_google_sub "
                    "ON users (google_sub)"
                )
            )
            conn.execute(
                text(
                    "UPDATE users SET status = 'APPROVED' "
                    "WHERE status IS NULL OR status = ''"
                )
            )
            if engine.dialect.name == "postgresql":
                conn.execute(
                    text(
                        "ALTER TABLE users ALTER COLUMN hashed_password "
                        "DROP NOT NULL"
                    )
                )
        if "ministries" in tables:
            # Catálogo oficial IASD (issue #8): slug estável, papel
            # coordenador (Escola Sabatina) e logo oficial opcional.
            columns = {c["name"] for c in inspector.get_columns("ministries")}
            if "slug" not in columns:
                conn.execute(
                    text("ALTER TABLE ministries ADD COLUMN slug VARCHAR(80)")
                )
            if "is_coordinator" not in columns:
                conn.execute(
                    text(
                        "ALTER TABLE ministries ADD COLUMN is_coordinator "
                        "BOOLEAN NOT NULL DEFAULT false"
                    )
                )
            if "logo_data_url" not in columns:
                conn.execute(
                    text("ALTER TABLE ministries ADD COLUMN logo_data_url TEXT")
                )
            conn.execute(
                text(
                    "CREATE UNIQUE INDEX IF NOT EXISTS ix_ministries_slug "
                    "ON ministries (slug)"
                )
            )
        if "volunteers" in tables and engine.dialect.name == "postgresql":
            # Telefone virou opcional: bancos criados antes têm NOT NULL.
            conn.execute(
                text("ALTER TABLE volunteers ALTER COLUMN phone DROP NOT NULL")
            )


def init_db(retries: int = 5, delay_seconds: float = 2.0) -> None:
    """Cria tabelas e seed, tolerando o banco ainda acordando (Neon/Render)."""
    last_error: Exception | None = None
    for attempt in range(1, retries + 1):
        try:
            Base.metadata.create_all(bind=engine)
            _migrate_existing_tables()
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
