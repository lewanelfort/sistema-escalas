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
    slug: Optional[str] = None
    color_hex: Optional[str] = None
    is_coordinator: bool = False
    logo_data_url: Optional[str] = None


class UserOut(ORMBase):
    id: int
    name: str
    email: str
    role: str
    ministry_id: Optional[int] = None
    is_active: bool
    status: str = "APPROVED"
    has_google: bool = False
    ministry_is_coordinator: bool = False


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
# Logo oficial subida pelo admin: data URL de imagem comprimida no
# cliente. Teto generoso para PNG transparente, sem estourar o banco.
LOGO_MAX_CHARS = 400_000


class _LogoValidator:
    @field_validator("logo_data_url", mode="before")
    @classmethod
    def _validate_logo(cls, value):
        if value is None or value == "":
            return None
        if not isinstance(value, str) or not value.startswith(
            ("data:image/png;base64,", "data:image/jpeg;base64,", "data:image/webp;base64,")
        ):
            raise ValueError("A logo precisa ser uma imagem PNG, JPG ou WebP.")
        if len(value) > LOGO_MAX_CHARS:
            raise ValueError("A logo ficou grande demais. Use uma imagem menor.")
        return value


class MinistryCreate(_LogoValidator, BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    description: Optional[str] = None
    color_hex: Optional[str] = Field(None, pattern="^#[0-9A-Fa-f]{6}$")
    is_active: bool = True
    is_coordinator: bool = False
    logo_data_url: Optional[str] = None


class MinistryUpdate(_LogoValidator, BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=255)
    description: Optional[str] = None
    color_hex: Optional[str] = Field(None, pattern="^#[0-9A-Fa-f]{6}$")
    is_active: Optional[bool] = None
    is_coordinator: Optional[bool] = None
    logo_data_url: Optional[str] = None


class MinistryOut(ORMBase):
    id: int
    name: str
    slug: Optional[str] = None
    description: Optional[str] = None
    color_hex: Optional[str] = None
    is_active: bool
    is_coordinator: bool = False
    logo_data_url: Optional[str] = None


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
    end_time: Optional[time] = None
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
    end_time: Optional[time] = None
    notes: Optional[str] = None


class ServiceEventBatchCreate(BaseModel):
    """Cultos recorrentes: gera os cultos de um mês de uma vez.

    weekdays usa a convenção do Python: 0=segunda ... 5=sábado, 6=domingo.
    A geração é idempotente: culto com mesmo título+data+horário de
    início já existente é pulado, nunca duplicado.
    """

    title: str = Field(..., min_length=1, max_length=255)
    weekdays: List[int] = Field(..., min_length=1, max_length=7)
    year: int = Field(..., ge=2000, le=2100)
    month: int = Field(..., ge=1, le=12)
    start_time: time
    end_time: Optional[time] = None
    notes: Optional[str] = None

    @field_validator("weekdays")
    @classmethod
    def _weekdays_valid(cls, value: List[int]) -> List[int]:
        if any(day < 0 or day > 6 for day in value):
            raise ValueError("Dia da semana inválido (use 0=segunda a 6=domingo).")
        return sorted(set(value))


class ServiceEventBatchOut(BaseModel):
    created: List[ServiceEventOut]
    skipped_dates: List[date]
    created_count: int
    skipped_count: int


# ---------- Assignments ----------
class AssignmentCreate(BaseModel):
    service_id: int
    ministry_id: int
    volunteer_id: int
    role_name: str = Field(..., min_length=1, max_length=255)
    points: int = Field(..., ge=1, le=3)


class CopyPreviousRequest(BaseModel):
    """Copiar escala (e programa, na Escola Sabatina) do culto anterior."""

    service_id: int
    ministry_id: int
    include_assignments: bool = True
    include_program: bool = True


class CopyPreviousOut(BaseModel):
    source_service: Optional[ServiceEventOut] = None
    copied: int = 0
    skipped: int = 0
    program_source_service: Optional[ServiceEventOut] = None
    program_copied: int = 0
    program_skipped: int = 0


class AssignmentConflictOut(BaseModel):
    """Outro ministério em que a pessoa já serve no mesmo culto.

    Só ministério e função — nenhum dado sensível (telefone etc.).
    """

    ministry_id: int
    ministry_name: str
    role_name: str


class RoleSuggestionOut(BaseModel):
    """Função já usada no ministério, na grafia canônica (a mais usada)."""

    role_name: str
    uses: int


class AssignmentOut(ORMBase):
    id: int
    role_name: str
    points: int
    created_by: Optional[int] = None
    service: ServiceEventOut
    ministry: MinistryBrief
    volunteer: VolunteerOut
    # Aviso (não bloqueio): outros ministérios da pessoa neste culto.
    conflicts: List[AssignmentConflictOut] = []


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


class ProgramPartCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    volunteer_id: Optional[int] = None
    ministry_id: Optional[int] = None
    notes: Optional[str] = Field(None, max_length=255)


class ProgramPartUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=120)
    volunteer_id: Optional[int] = None
    ministry_id: Optional[int] = None
    notes: Optional[str] = Field(None, max_length=255)


class ProgramPartOut(BaseModel):
    id: int
    service_id: int
    name: str
    sort_order: int
    volunteer_id: Optional[int] = None
    volunteer_name: Optional[str] = None
    ministry_id: Optional[int] = None
    ministry_name: Optional[str] = None
    ministry_color_hex: Optional[str] = None
    notes: Optional[str] = None


class ProgramPartReorder(BaseModel):
    ordered_ids: List[int]


class ScheduleOut(BaseModel):
    items: List[ScheduleItemOut]
    # Campo aditivo: clientes antigos ignoram e continuam lendo só `items`.
    events: List[ScheduleEventOut] = []
    # Partes do programa da Escola Sabatina no período (aditivo).
    program_parts: List[ProgramPartOut] = []
