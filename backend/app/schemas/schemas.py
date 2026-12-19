import re
from datetime import date, time
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.phone import normalize_br_phone
from app.core.security import MAX_PASSWORD_BYTES


class ORMBase(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# Sem teto, nota gigante era guardada e voltava em toda lista.
NOTES_MAX_CHARS = 1000
DESCRIPTION_MAX_CHARS = 2000

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class _StripNameValidator:
    # Strip antes do min_length: nome só com espaços vira 422.

    @field_validator(
        "name", "full_name", "title", "role_name",
        mode="before", check_fields=False,
    )
    @classmethod
    def _strip_name(cls, value):
        return value.strip() if isinstance(value, str) else value


class _RejectNullValidator:
    # Null explícito vira 422; omitido segue sendo não mexer.

    @field_validator(
        "name", "full_name", "title", "email", "password", "role",
        "is_active", "is_coordinator", "color_hex", "service_date",
        "start_time",
        mode="before", check_fields=False,
    )
    @classmethod
    def _reject_null(cls, value):
        if value is None:
            raise ValueError("Campo obrigatório não pode ser nulo.")
        return value


class _EmailValidator:
    # Sem normalizar, caixa diferente virava outra conta.

    @field_validator("email", mode="before", check_fields=False)
    @classmethod
    def _normalize_email(cls, value):
        if not isinstance(value, str):
            return value
        normalized = value.strip().lower()
        if len(normalized) > 255 or not _EMAIL_RE.match(normalized):
            raise ValueError("E-mail inválido.")
        return normalized


class _NewPasswordValidator:

    @field_validator(
        "password", "new_password", mode="before", check_fields=False
    )
    @classmethod
    def _check_password_size(cls, value):
        if isinstance(value, str) and len(value.encode()) > MAX_PASSWORD_BYTES:
            raise ValueError(
                "A senha pode ter no máximo 72 bytes. "
                "Letras com acento contam como mais de um byte."
            )
        return value


class _OptionalTextValidator:

    @field_validator(
        "notes", "description", mode="before", check_fields=False
    )
    @classmethod
    def _strip_optional_text(cls, value):
        if isinstance(value, str):
            return value.strip() or None
        return value


class LoginRequest(BaseModel):
    email: str = Field(..., max_length=255)
    # Sem teto de 72 aqui: conta antiga com senha longa precisa entrar.
    password: str = Field(..., min_length=1, max_length=1024)

    @field_validator("email", mode="before")
    @classmethod
    def _normalize_login_email(cls, value):
        # E-mail torto no login responde igual a senha errada.
        return value.strip().lower() if isinstance(value, str) else value


class MinistryBrief(ORMBase):
    id: int
    name: str
    slug: Optional[str] = None
    color_hex: Optional[str] = None
    is_coordinator: bool = False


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
    """Botão customizado manda o access_token do Google."""

    access_token: str = Field(..., min_length=1, max_length=8192)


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


class ChangePasswordRequest(_NewPasswordValidator, BaseModel):
    # Senha atual sem teto de 72: conta antiga troca sem travar.
    current_password: str = Field(..., min_length=1, max_length=1024)
    new_password: str = Field(..., min_length=6)


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class UserCreate(
    _StripNameValidator, _EmailValidator, _NewPasswordValidator, BaseModel
):
    # Maior que a coluna vira 422 aqui, não 500 no Postgres.
    name: str = Field(..., min_length=1, max_length=120)
    email: str
    password: str = Field(..., min_length=6)
    role: str = Field(..., pattern="^(ADMIN|PRESIDENT|VOLUNTEER)$")
    ministry_id: Optional[int] = None
    is_active: bool = True


class UserUpdate(
    _StripNameValidator, _RejectNullValidator, _EmailValidator,
    _NewPasswordValidator, BaseModel,
):
    name: Optional[str] = Field(None, min_length=1, max_length=120)
    email: Optional[str] = Field(None, max_length=255)
    password: Optional[str] = Field(None, min_length=6)
    role: Optional[str] = Field(None, pattern="^(ADMIN|PRESIDENT|VOLUNTEER)$")
    ministry_id: Optional[int] = None
    is_active: Optional[bool] = None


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


class MinistryCreate(
    _LogoValidator, _StripNameValidator, _OptionalTextValidator, BaseModel
):
    name: str = Field(..., min_length=1, max_length=100)
    description: Optional[str] = Field(None, max_length=DESCRIPTION_MAX_CHARS)
    color_hex: Optional[str] = Field(None, pattern="^#[0-9A-Fa-f]{6}$")
    is_active: bool = True
    is_coordinator: bool = False
    logo_data_url: Optional[str] = None


class MinistryUpdate(
    _LogoValidator, _StripNameValidator, _RejectNullValidator,
    _OptionalTextValidator, BaseModel,
):
    name: Optional[str] = Field(None, min_length=1, max_length=100)
    description: Optional[str] = Field(None, max_length=DESCRIPTION_MAX_CHARS)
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


class _PhoneValidator:
    """Telefone opcional, mas válido e normalizado (E.164) se preenchido.

    Só valida na escrita: telefones antigos em formato livre continuam
    sendo lidos normalmente pelo VolunteerOut.
    """

    @field_validator("phone", mode="before")
    @classmethod
    def _validate_phone(cls, value):
        return normalize_br_phone(value)


class VolunteerCreate(
    _PhoneValidator, _StripNameValidator, _OptionalTextValidator, BaseModel
):
    full_name: str = Field(..., min_length=1, max_length=150)
    phone: Optional[str] = Field(None, max_length=30)
    notes: Optional[str] = Field(None, max_length=NOTES_MAX_CHARS)
    is_active: bool = True


class VolunteerUpdate(
    _PhoneValidator, _StripNameValidator, _RejectNullValidator,
    _OptionalTextValidator, BaseModel,
):
    full_name: Optional[str] = Field(None, min_length=1, max_length=150)
    phone: Optional[str] = Field(None, max_length=30)
    notes: Optional[str] = Field(None, max_length=NOTES_MAX_CHARS)
    is_active: Optional[bool] = None


class VolunteerOut(ORMBase):
    id: int
    full_name: str
    phone: Optional[str] = None
    notes: Optional[str] = None
    is_active: bool


class DailyPointsOut(BaseModel):
    volunteer_id: int
    full_name: str
    total_points: int


class MinistryVolunteerOut(ORMBase):
    id: int
    ministry_id: int
    volunteer_id: int
    volunteer: VolunteerOut


class ServiceEventCreate(
    _StripNameValidator, _OptionalTextValidator, BaseModel
):
    title: str = Field(..., min_length=1, max_length=150)
    service_date: date
    start_time: time
    end_time: Optional[time] = None
    notes: Optional[str] = Field(None, max_length=NOTES_MAX_CHARS)


class ServiceEventUpdate(
    _StripNameValidator, _RejectNullValidator, _OptionalTextValidator,
    BaseModel,
):
    title: Optional[str] = Field(None, min_length=1, max_length=150)
    service_date: Optional[date] = None
    start_time: Optional[time] = None
    end_time: Optional[time] = None
    notes: Optional[str] = Field(None, max_length=NOTES_MAX_CHARS)


class ServiceEventOut(ORMBase):
    id: int
    title: str
    service_date: date
    start_time: time
    end_time: Optional[time] = None
    notes: Optional[str] = None


class ServiceEventBatchCreate(
    _StripNameValidator, _OptionalTextValidator, BaseModel
):
    """Cultos recorrentes: gera os cultos de um mês de uma vez.

    weekdays usa a convenção do Python: 0=segunda ... 5=sábado, 6=domingo.
    A geração é idempotente: culto com mesmo título+data+horário de
    início já existente é pulado, nunca duplicado.
    """

    title: str = Field(..., min_length=1, max_length=150)
    weekdays: List[int] = Field(..., min_length=1, max_length=7)
    year: int = Field(..., ge=2000, le=2100)
    month: int = Field(..., ge=1, le=12)
    start_time: time
    end_time: Optional[time] = None
    notes: Optional[str] = Field(None, max_length=NOTES_MAX_CHARS)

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


class AssignmentCreate(_StripNameValidator, BaseModel):
    service_id: int
    ministry_id: int
    volunteer_id: int
    role_name: str = Field(..., min_length=1, max_length=100)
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


class ProgramPartCreate(
    _StripNameValidator, _OptionalTextValidator, BaseModel
):
    name: str = Field(..., min_length=1, max_length=120)
    volunteer_id: Optional[int] = None
    ministry_id: Optional[int] = None
    notes: Optional[str] = Field(None, max_length=255)


class ProgramPartUpdate(
    _StripNameValidator, _RejectNullValidator, _OptionalTextValidator,
    BaseModel,
):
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
    ordered_ids: List[int] = Field(..., max_length=500)


class ScheduleOut(BaseModel):
    items: List[ScheduleItemOut]
    # Campo aditivo: clientes antigos ignoram e continuam lendo só `items`.
    events: List[ScheduleEventOut] = []
    # Partes do programa da Escola Sabatina no período (aditivo).
    program_parts: List[ProgramPartOut] = []


class MonthlyStatsOut(BaseModel):
    """Só contagens: nenhum nome ou telefone sai neste endpoint."""

    year: int
    month: int
    active_ministries: int
    volunteers: int
    services: int
    services_with_assignments: int
    assignments: int
    approved_presidents: int
