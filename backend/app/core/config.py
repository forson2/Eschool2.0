"""All settings come from environment variables (or a local .env file).
Nothing secret is ever written in the code."""
import ipaddress
from functools import lru_cache

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "Eschool API"
    environment: str = "development"  # development | test | production

    # postgresql+psycopg://user:password@host:5432/dbname
    database_url: str = "postgresql+psycopg://eschool:eschool@localhost:5432/eschool"

    # Long random string. Generate one with:  python -c "import secrets; print(secrets.token_urlsafe(64))"
    jwt_secret: str = ""
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 15
    # "Remember me" keeps a device signed in this long (same as the old Flask app)
    refresh_token_days_remember: int = 30
    # Without "remember me" a device stays signed in this long
    refresh_token_days_default: int = 1

    # Comma-separated list of web origins allowed to call the API from a browser
    cors_origins: str = "http://localhost:3000"

    # Servers allowed to pass on the visitor's real IP in X-Forwarded-For (the Next.js
    # web server, a load balancer). Comma-separated addresses or ranges like 172.16.0.0/12.
    trusted_proxies: str = "127.0.0.1,::1"

    # Sign in with Google (the same Google Cloud values the old app used). Empty: the button answers that Google
    # sign-in isn't available, as before.
    google_client_id: str = ""
    google_client_secret: str = ""
    # where Google's one-time codes are swapped (only changed for tests, to a stand-in for Google)
    google_token_url: str = "https://oauth2.googleapis.com/token"

    # Wrong-password protection (same numbers as the old app)
    login_max_fails_per_email: int = 5
    login_max_fails_per_ip: int = 20
    login_lock_minutes: int = 15

    @field_validator("jwt_secret")
    @classmethod
    def _secret_required(cls, v: str, info) -> str:
        if not v or len(v) < 32:
            raise ValueError("JWT_SECRET must be set to a random string of at least 32 characters")
        return v

    def is_trusted_proxy(self, host: str | None) -> bool:
        if not host:
            return False
        for item in (p.strip() for p in self.trusted_proxies.split(",")):
            if not item:
                continue
            if item == host:
                return True
            try:
                if ipaddress.ip_address(host) in ipaddress.ip_network(item, strict=False):
                    return True
            except ValueError:
                continue
        return False

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
