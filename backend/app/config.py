from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: str = Field(
        default="postgresql+asyncpg://postgres:postgres@localhost:5432/twiggy_genie"
    )
    confirmation_secret: str = Field(
        default="dev-only-change-me-before-deploying-to-production"
    )
    app_env: str = Field(default="development")
    cors_origins: str = Field(default="http://localhost:5173,http://127.0.0.1:5173")
    mcp_allowed_origins: str = Field(default="http://localhost:5173,http://127.0.0.1:5173")

    confirmation_ttl_seconds: int = Field(default=600, ge=60, le=3600)
    eval_token_ttl_hours: int = Field(default=24, ge=1, le=720)
    auth_token_ttl_hours: int = Field(default=168, ge=1, le=2160)
    reconfirm_threshold_inr: float = Field(default=2000.0, gt=0)
    order_stage_delay_seconds: float = Field(default=3.0, ge=0.1, le=60.0)

    data_dir: str = Field(default="../data")
    gemini_api_key: str = Field(default="")
    gemini_model: str = Field(default="gemini-2.5-flash")

    @field_validator("database_url", mode="before")
    @classmethod
    def normalize_async_pg_url(cls, value: str) -> str:
        if not value:
            return value
        if value.startswith("postgres://"):
            return value.replace("postgres://", "postgresql+asyncpg://", 1)
        if value.startswith("postgresql://") and "+asyncpg" not in value:
            return value.replace("postgresql://", "postgresql+asyncpg://", 1)
        return value

    @property
    def cors_origin_list(self) -> list[str]:
        return [item.strip() for item in self.cors_origins.split(",") if item.strip()]

    @property
    def mcp_allowed_origin_list(self) -> list[str]:
        return [item.strip() for item in self.mcp_allowed_origins.split(",") if item.strip()]

    @property
    def resolved_data_dir(self) -> Path:
        raw = Path(self.data_dir)
        if raw.is_absolute():
            return raw
        return (Path(__file__).resolve().parent.parent / raw).resolve()


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
