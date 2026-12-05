from functools import lru_cache
from typing import Literal

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime configuration. Everything comes from the environment; nothing is hardcoded."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    supabase_url: str
    supabase_publishable_key: str
    supabase_jwt_secret: SecretStr | None = None
    # Only the agent worker uses this. The HTTP API never does: it always acts as the caller.
    supabase_secret_key: SecretStr | None = None
    # Shared with the web app so it can wake the worker (POST /internal/drain). Unset: no route.
    drain_token: SecretStr | None = None
    cors_origins: list[str] = ["http://localhost:3000"]
    environment: Literal["development", "test", "production"] = "development"

    @property
    def base_url(self) -> str:
        return self.supabase_url.rstrip("/")

    @property
    def issuer(self) -> str:
        return f"{self.base_url}/auth/v1"

    @property
    def jwks_url(self) -> str:
        return f"{self.issuer}/.well-known/jwks.json"

    @property
    def rest_url(self) -> str:
        return f"{self.base_url}/rest/v1"


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]
