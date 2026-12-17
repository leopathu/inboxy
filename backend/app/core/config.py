from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables, runtime config file, or defaults."""

    app_name: str = "Inboxy Admin API"
    app_version: str = "1.2.0"
    api_v1_prefix: str = "/api/v1"
    database_url: str = "sqlite:///./inboxy_admin.db"
    secret_key: str = "inboxy-dev-secret-key-change-in-production"
    access_token_ttl_minutes: int = 720
    session_cookie_name: str = "inboxy_session"
    smtp_delivery_enabled: bool = True
    embedded_worker: bool = True
    scheduler_poll_seconds: int = 30
    webhook_secret: str = ""
    auto_seed_demo: bool = False
    runtime_config_path: str = "inboxy.config.json"
    cors_origins: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
    ]

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")


def apply_runtime_config(target_settings: Settings) -> None:
    """Overlay persisted installer configuration unless explicit env vars override them."""
    env_cfg = os.environ.get("INBOXY_CONFIG_FILE")
    if env_cfg:
        target_settings.runtime_config_path = env_cfg

    cfg_path = Path(target_settings.runtime_config_path)
    if not cfg_path.is_file():
        return
    try:
        data = json.loads(cfg_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return
    if not isinstance(data, dict):
        return

    if "database_url" in data and data["database_url"] and "DATABASE_URL" not in os.environ:
        target_settings.database_url = str(data["database_url"])
    if "app_name" in data and data["app_name"] and "APP_NAME" not in os.environ:
        target_settings.app_name = str(data["app_name"])
    if "secret_key" in data and data["secret_key"] and "SECRET_KEY" not in os.environ:
        target_settings.secret_key = str(data["secret_key"])


def save_runtime_config(updates: dict[str, Any], target_settings: Settings | None = None) -> Path:
    """Persist installer configuration atomically to JSON for restarts."""
    cfg_obj = target_settings or settings
    cfg_path = Path(cfg_obj.runtime_config_path)
    cfg_path.parent.mkdir(parents=True, exist_ok=True)
    existing: dict[str, Any] = {}
    if cfg_path.is_file():
        try:
            loaded = json.loads(cfg_path.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                existing = loaded
        except (OSError, json.JSONDecodeError):
            existing = {}

    existing.update(updates)
    cfg_path.write_text(json.dumps(existing, indent=2) + "\n", encoding="utf-8")
    return cfg_path


settings = Settings()
apply_runtime_config(settings)
