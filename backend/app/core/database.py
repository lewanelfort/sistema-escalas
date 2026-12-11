from collections.abc import Generator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import settings


_connect_args = (
    {"check_same_thread": False}
    if settings.DATABASE_URL.startswith("sqlite")
    else {}
)

engine = create_engine(
    settings.DATABASE_URL,
    pool_pre_ping=True,
    connect_args=_connect_args,
)

SessionLocal = sessionmaker(
    bind=engine,
    autoflush=False,
    expire_on_commit=False,
)


class Base(DeclarativeBase):
    """Classe base declarativa de todos os modelos SQLAlchemy."""


def get_db() -> Generator[Session, None, None]:
    """Dependência do FastAPI que entrega uma sessão e a fecha ao final da requisição."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
