from functools import lru_cache
from typing import Any

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Configurações carregadas de variáveis de ambiente (ou do arquivo .env)."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    DATABASE_URL: str
    SECRET_KEY: str
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 8

    # Porta do serviço único (o Render injeta PORT; localmente fica 8000).
    PORT: int = 8000

    # Admin criado pelo seed na primeira subida. Sem e-mail/senha definidos,
    # nenhum admin é criado (ver seed.py) — nunca existe senha padrão.
    ADMIN_EMAIL: str = ""
    ADMIN_PASSWORD: str = ""

    # Login com Google (opcional): Client ID OAuth "Web" do Google Cloud.
    # Sem esta variável o botão não aparece e o login por senha segue normal.
    GOOGLE_CLIENT_ID: str = ""

    # true apenas para demonstração local: cria voluntários/cultos fictícios.
    # Em produção deve ficar false (padrão).
    SEED_DEMO: bool = False

    # Documentação interativa da API (/docs, /redoc, /openapi.json).
    # Desligada por padrão: em produção ela entrega o mapa de endpoints
    # para qualquer visitante. Ligar só no dev local (ENABLE_API_DOCS=true).
    ENABLE_API_DOCS: bool = False

    # Confiar nos cabeçalhos X-Forwarded-For/-Proto do proxy da frente
    # (Render/Cloudflare) para identificar o IP real no rate limit do
    # login e decidir o HSTS. Só ligar atrás de um proxy que sobrescreve/
    # acrescenta esses cabeçalhos e sem acesso direto ao processo —
    # senão quem chama direto forja o IP e escapa do limite. No Render
    # a variável RENDER=true já existe e ativa a confiança sozinha.
    TRUST_PROXY_HEADERS: bool = False

    # Origens liberadas no CORS. Em produção o frontend é servido pelo
    # próprio backend (mesma origem), então isto só importa para o dev
    # local (Vite em outra porta). Aceita lista separada por vírgulas:
    # CORS_ORIGINS=http://localhost:5173,https://exemplo.com
    CORS_ORIGINS: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def _parse_cors_origins(cls, value: Any) -> Any:
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value

    @field_validator("DATABASE_URL", mode="before")
    @classmethod
    def _normalize_database_url(cls, value: Any) -> Any:
        # Alguns provedores entregam postgres://, que o SQLAlchemy não aceita.
        if isinstance(value, str) and value.startswith("postgres://"):
            return "postgresql://" + value[len("postgres://"):]
        return value


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
