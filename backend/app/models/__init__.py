"""Modelos SQLAlchemy 2.0 do sistema.

Regras v3.0 aplicadas:
- Datas de culto como Date e horarios como Time, sem conversao para UTC.
- Assignment NAO possui UNIQUE em (volunteer_id, date). Um voluntario pode servir
  mais de uma vez no mesmo dia; o limite de 3 pontos por dia e validado na camada
  de servico (etapa seguinte). A unicidade fica apenas em
  (service_id, ministry_id, volunteer_id, role_name).
- Diretorio centralizado: volunteers (global, somente ADMIN) e
  ministry_volunteers (vinculo N:N com ministerios).
"""

import enum
from datetime import date, datetime, time

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Enum,
    ForeignKey,
    Integer,
    String,
    Text,
    Time,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class UserRole(str, enum.Enum):
    ADMIN = "ADMIN"
    PRESIDENT = "PRESIDENT"
    VOLUNTEER = "VOLUNTEER"


class UserStatus(str, enum.Enum):
    """Aprovação de acesso: conta Google nova nasce PENDING, sem acesso,
    até o admin aprovar (papel + ministério) ou recusar."""

    APPROVED = "APPROVED"
    PENDING = "PENDING"
    REJECTED = "REJECTED"


class Ministry(Base):
    __tablename__ = "ministries"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    # Chave estável do catálogo oficial IASD (ex.: "escola-sabatina").
    # Nulo para ministério criado à mão fora do catálogo.
    slug: Mapped[str | None] = mapped_column(
        String(80), unique=True, index=True, nullable=True
    )
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    color_hex: Mapped[str] = mapped_column(String(7), nullable=False, default="#6B7280")
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    # Escola Sabatina: o presidente coordena o programa de sábado e pode
    # escalar voluntários/ministérios além do próprio ministério.
    is_coordinator: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    # Logo oficial do ministério, subida pelo admin (data URL comprimida
    # no cliente, com teto de tamanho validado no schema).
    logo_data_url: Mapped[str | None] = mapped_column(Text, nullable=True)

    users: Mapped[list["User"]] = relationship(back_populates="ministry")
    volunteer_links: Mapped[list["MinistryVolunteer"]] = relationship(
        back_populates="ministry", cascade="all, delete-orphan"
    )
    assignments: Mapped[list["Assignment"]] = relationship(
        back_populates="ministry", cascade="all, delete-orphan"
    )


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    # Nullable: conta só-Google não tem senha local.
    hashed_password: Mapped[str | None] = mapped_column(String(255), nullable=True)
    # Identificador estável da conta Google (claim "sub"), quando vinculada.
    google_sub: Mapped[str | None] = mapped_column(
        String(255), unique=True, index=True, nullable=True
    )
    # Texto (não Enum do banco) para a migração aditiva ser simples e
    # idempotente em Postgres/SQLite; valores em UserStatus.
    status: Mapped[str] = mapped_column(
        String(20), nullable=False,
        default=UserStatus.APPROVED.value, server_default=text("'APPROVED'"),
    )
    role: Mapped[UserRole] = mapped_column(
        Enum(UserRole, name="user_role"), nullable=False, default=UserRole.VOLUNTEER
    )
    ministry_id: Mapped[int | None] = mapped_column(
        ForeignKey("ministries.id", ondelete="SET NULL"), nullable=True
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )

    ministry: Mapped[Ministry | None] = relationship(back_populates="users")

    @property
    def has_google(self) -> bool:
        return self.google_sub is not None

    @property
    def ministry_is_coordinator(self) -> bool:
        """Presidente da Escola Sabatina coordena além do próprio ministério."""
        return bool(self.ministry and self.ministry.is_coordinator)


class Volunteer(Base):
    __tablename__ = "volunteers"

    id: Mapped[int] = mapped_column(primary_key=True)
    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    # Opcional no cadastro; se preenchido, validado/normalizado (E.164) no schema.
    phone: Mapped[str | None] = mapped_column(String(30), nullable=True)
    avatar_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    ministry_links: Mapped[list["MinistryVolunteer"]] = relationship(
        back_populates="volunteer", cascade="all, delete-orphan"
    )
    assignments: Mapped[list["Assignment"]] = relationship(
        back_populates="volunteer", cascade="all, delete-orphan"
    )


class MinistryVolunteer(Base):
    __tablename__ = "ministry_volunteers"
    __table_args__ = (
        UniqueConstraint("ministry_id", "volunteer_id", name="uq_ministry_volunteer"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    ministry_id: Mapped[int] = mapped_column(
        ForeignKey("ministries.id", ondelete="CASCADE"), nullable=False
    )
    volunteer_id: Mapped[int] = mapped_column(
        ForeignKey("volunteers.id", ondelete="CASCADE"), nullable=False
    )

    ministry: Mapped[Ministry] = relationship(back_populates="volunteer_links")
    volunteer: Mapped[Volunteer] = relationship(back_populates="ministry_links")


class ServiceEvent(Base):
    __tablename__ = "service_events"

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(150), nullable=False)
    service_date: Mapped[date] = mapped_column(Date, nullable=False)
    start_time: Mapped[time] = mapped_column(Time, nullable=False)
    end_time: Mapped[time | None] = mapped_column(Time, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    assignments: Mapped[list["Assignment"]] = relationship(
        back_populates="service", cascade="all, delete-orphan"
    )


class Assignment(Base):
    __tablename__ = "assignments"
    __table_args__ = (
        UniqueConstraint(
            "service_id",
            "ministry_id",
            "volunteer_id",
            "role_name",
            name="uq_assignment_slot",
        ),
        CheckConstraint("points BETWEEN 1 AND 3", name="ck_assignment_points_range"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    service_id: Mapped[int] = mapped_column(
        ForeignKey("service_events.id", ondelete="CASCADE"), nullable=False
    )
    ministry_id: Mapped[int] = mapped_column(
        ForeignKey("ministries.id", ondelete="CASCADE"), nullable=False
    )
    volunteer_id: Mapped[int] = mapped_column(
        ForeignKey("volunteers.id", ondelete="CASCADE"), nullable=False
    )
    role_name: Mapped[str] = mapped_column(String(100), nullable=False)
    points: Mapped[int] = mapped_column(
        Integer, nullable=False, default=1, server_default=text("1")
    )
    created_by: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )

    service: Mapped[ServiceEvent] = relationship(back_populates="assignments")
    ministry: Mapped[Ministry] = relationship(back_populates="assignments")
    volunteer: Mapped[Volunteer] = relationship(back_populates="assignments")
    creator: Mapped[User] = relationship()


class ProgramPart(Base):
    """Parte do programa da Escola Sabatina num evento (ex.: Abertura).

    Quem responde pela parte pode ser um voluntário, um ministério
    inteiro, ou os dois (ministério responsável + pessoa à frente).
    Só admin e presidente coordenador montam o programa.
    """

    __tablename__ = "program_parts"

    id: Mapped[int] = mapped_column(primary_key=True)
    service_id: Mapped[int] = mapped_column(
        ForeignKey("service_events.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    sort_order: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )
    volunteer_id: Mapped[int | None] = mapped_column(
        ForeignKey("volunteers.id", ondelete="SET NULL"), nullable=True
    )
    ministry_id: Mapped[int | None] = mapped_column(
        ForeignKey("ministries.id", ondelete="SET NULL"), nullable=True
    )
    notes: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_by: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )

    service: Mapped[ServiceEvent] = relationship()
    volunteer: Mapped[Volunteer | None] = relationship()
    ministry: Mapped[Ministry | None] = relationship()
    creator: Mapped[User] = relationship()


__all__ = [
    "UserRole",
    "UserStatus",
    "Ministry",
    "User",
    "Volunteer",
    "MinistryVolunteer",
    "ServiceEvent",
    "Assignment",
    "ProgramPart",
]
