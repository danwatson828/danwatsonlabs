from functools import lru_cache
from typing import Literal

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

AiMode = Literal["replay", "byok", "hosted"]


class Settings(BaseSettings):
    """All config comes from env vars (or a local, git-ignored .env)."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    ai_mode: AiMode = "replay"
    anthropic_model: str = "claude-opus-5-5"
    # Hosted mode only. Server key; never needed for replay or BYOK.
    anthropic_api_key: SecretStr | None = None
    hosted_monthly_spend_cap_usd: float = 25.0
    hosted_requests_per_minute: int = 10
    # Where the ACO agent's scenario tool finds the payment engine (ADR-004).
    aco_app_url: str = "https://aco.danwatsonlabs.com"
    cors_origins: list[str] = [
        "https://danwatsonlabs.com",
        "https://aco.danwatsonlabs.com",
        "https://frontoffice.danwatsonlabs.com",
        "http://localhost:3000",
        "http://localhost:3001",
        "http://localhost:3002",
    ]


@lru_cache
def get_settings() -> Settings:
    return Settings()
