from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", extra="ignore")

    ambiente: str = "desenvolvimento"
    database_url: str = f"sqlite:///{(BACKEND_DIR / 'farmaceutico.db').as_posix()}"
    # Em produção, defina JWT_SECRET (>= 32 caracteres). O padrão só serve para desenvolvimento local.
    jwt_secret: str = "dev-somente-local-troque-em-producao-0123456789"
    jwt_minutos: int = 60 * 8
    cookie_seguro: bool = False  # True em produção (HTTPS)
    cors_origins: list[str] = ["http://localhost:5103", "http://127.0.0.1:5103"]
    anthropic_api_key: str | None = None
    modelo_claude: str = "claude-sonnet-5-5"
    retencao_dias: int = 180  # conversas encerradas são anonimizadas após este prazo
    versao_termo: str = "2026.11"
    log_level: str = "INFO"


@lru_cache
def get_settings() -> Settings:
    return Settings()
