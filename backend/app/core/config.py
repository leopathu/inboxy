from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables or defaults."""

    app_name: str = "Inboxy Admin API"
    app_version: str = "0.1.0"
    api_v1_prefix: str = "/api/v1"
    database_url: str = "sqlite:///./inboxy_admin.db"
    secret_key: str = "inboxy-dev-secret-key-change-in-production"
    access_token_ttl_minutes: int = 720
    session_cookie_name: str = "inboxy_session"
    smtp_delivery_enabled: bool = True
    scheduler_poll_seconds: int = 30
    webhook_secret: str = ""
    cors_origins: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
    ]

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")


settings = Settings()
