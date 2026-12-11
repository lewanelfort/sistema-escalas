from collections.abc import Generator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import settings


engine = create_engine(
    settings.DATABASE_URL,
    pool_pre_ping=True,
)

SessionLocal = sessionmaker(
    bind=engine,
    autoflush=False,
    expire_on_commit=False,
)


class Base(DeclarativeBase):
    """Classe base declarativa de todos os modelos SQLAlchemy."""


def get_db() -> Generator[Session, None, None]:
    """Dependencia do FastAPI que entrega uma sessao e a fecha ao final da requisicao."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
