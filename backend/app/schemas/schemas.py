from datetime import date, time
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.core.phone import normalize_br_phone


class ORMBase(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------- Auth ----------
class LoginRequest(BaseModel):
    email: str
    password: str = Field(..., min_length=1)


class MinistryBrief(ORMBase):
    id: int
    name: str
    color_hex: Optional[str] = None


class UserOut(ORMBase):
    id: int
    name: str
    email: str
    role: str
    ministry_id: Optional[int] = None
    is_active: bool
    status: str = "APPROVED"
    has_google: bool = False


class AuthConfigOut(BaseModel):
    google_client_id: Optional[str] = None


class GoogleLoginRequest(BaseModel):
    """Botão customizado manda access_token; credential (ID token) é o
    formato antigo, mantido por compatibilidade. Exatamente um dos dois."""

    credential: Optional[str] = Field(None, min_length=1)
    access_token: Optional[str] = Field(None, min_length=1)

    @model_validator(mode="after")
    def _exactly_one(self):
        if bool(self.credential) == bool(self.access_token):
            raise ValueError("Envie credential ou access_token.")
        return self


class GoogleAuthOut(BaseModel):
    """approved: traz token+usuário. pending: sem token, aguardando admin."""

    status: str
    detail: Optional[str] = None
    access_token: Optional[str] = None
    token_type: str = "bearer"
    user: Optional[UserOut] = None


class ApproveUserRequest(BaseModel):
    role: str = Field(..., pattern="^(ADMIN|PRESIDENT)$")
    ministry_id: Optional[int] = None


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=1)
    new_password: str = Field(..., min_length=6)


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# ---------- Users ----------
class UserCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    email: str
    password: str = Field(..., min_length=6)
    role: str = Field(..., pattern="^(ADMIN|PRESIDENT|VOLUNTEER)$")
    ministry_id: Optional[int] = None
    is_active: bool = True


class UserUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=255)
    email: Optional[str] = None
    password: Optional[str] = Field(None, min_length=6)
    role: Optional[str] = Field(None, pattern="^(ADMIN|PRESIDENT|VOLUNTEER)$")
    ministry_id: Optional[int] = None
    is_active: Optional[bool] = None


# ---------- Ministries ----------
class MinistryCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    description: Optional[str] = None
    color_hex: Optional[str] = Field(None, pattern="^#[0-9A-Fa-f]{6}$")
    is_active: bool = True


class MinistryUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=255)
    description: Optional[str] = None
    color_hex: Optional[str] = Field(None, pattern="^#[0-9A-Fa-f]{6}$")
    is_active: Optional[bool] = None


class MinistryOut(ORMBase):
    id: int
    name: str
    description: Optional[str] = None
    color_hex: Optional[str] = None
    is_active: bool


# ---------- Volunteers ----------
class _PhoneValidator:
    """Telefone opcional, mas válido e normalizado (E.164) se preenchido.

    Só valida na escrita: telefones antigos em formato livre continuam
    sendo lidos normalmente pelo VolunteerOut.
    """

    @field_validator("phone", mode="before")
    @classmethod
    def _validate_phone(cls, value):
        return normalize_br_phone(value)


class VolunteerCreate(_PhoneValidator, BaseModel):
    full_name: str = Field(..., min_length=1, max_length=255)
    phone: Optional[str] = Field(None, max_length=30)
    avatar_url: Optional[str] = None
    notes: Optional[str] = None
    is_active: bool = True


class VolunteerUpdate(_PhoneValidator, BaseModel):
    full_name: Optional[str] = Field(None, min_length=1, max_length=255)
    phone: Optional[str] = Field(None, max_length=30)
    avatar_url: Optional[str] = None
    notes: Optional[str] = None
    is_active: Optional[bool] = None


class VolunteerOut(ORMBase):
    id: int
    full_name: str
    phone: Optional[str] = None
    avatar_url: Optional[str] = None
    notes: Optional[str] = None
    is_active: bool
    points_on_date: Optional[int] = None  # preenchido apenas quando ?date= é informado


class DailyPointsOut(BaseModel):
    volunteer_id: int
    full_name: str
    total_points: int


# ---------- MinistryVolunteers ----------
class MinistryVolunteerOut(ORMBase):
    id: int
    ministry_id: int
    volunteer_id: int
    volunteer: VolunteerOut


# ---------- ServiceEvents ----------
class ServiceEventCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)
    service_date: date
    start_time: time
    end_time: time
    notes: Optional[str] = None


class ServiceEventUpdate(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=255)
    service_date: Optional[date] = None
    start_time: Optional[time] = None
    end_time: Optional[time] = None
    notes: Optional[str] = None


class ServiceEventOut(ORMBase):
    id: int
    title: str
    service_date: date
    start_time: time
    end_time: time
    notes: Optional[str] = None


# ---------- Assignments ----------
class AssignmentCreate(BaseModel):
    service_id: int
    ministry_id: int
    volunteer_id: int
    role_name: str = Field(..., min_length=1, max_length=255)
    points: int = Field(..., ge=1, le=3)


class AssignmentOut(ORMBase):
    id: int
    role_name: str
    points: int
    created_by: Optional[int] = None
    service: ServiceEventOut
    ministry: MinistryBrief
    volunteer: VolunteerOut


class ScheduleItemOut(BaseModel):
    assignment_id: int
    service_id: int
    service_title: str
    service_date: date
    start_time: time
    end_time: Optional[time] = None
    ministry_id: int
    ministry_name: str
    ministry_color_hex: Optional[str] = None
    volunteer_id: int
    volunteer_name: str
    role_name: str
    points: int


class ScheduleEventOut(BaseModel):
    """Culto/evento do período, mesmo sem ninguém escalado.

    É o que permite à Escala Geral mostrar os buracos do mês: antes a
    consulta partia das escalações e culto vazio simplesmente sumia.
    """

    service_id: int
    service_title: str
    service_date: date
    start_time: time
    end_time: Optional[time] = None
    has_assignments: bool


class ScheduleOut(BaseModel):
    items: List[ScheduleItemOut]
    # Campo aditivo: clientes antigos ignoram e continuam lendo só `items`.
    events: List[ScheduleEventOut] = []
