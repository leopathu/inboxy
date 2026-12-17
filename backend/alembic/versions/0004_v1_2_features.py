"""Inboxy v1.2.0 schema enhancements (AI providers, chatbot, DKIM, webhooks, block builder, MFA).

Revision ID: 0004_v1_2_features
Revises: 0003_installer_app_branding
Create Date: 2026-12-17
"""
from __future__ import annotations

from alembic import op

from app.db.database import Base
from app.db.migrations import _apply_0004_v1_2_features
from app.models import admin as _admin_models  # noqa: F401

revision = "0004_v1_2_features"
down_revision = "0003_installer_app_branding"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    Base.metadata.create_all(bind=bind)
    _apply_0004_v1_2_features(bind.engine)


def downgrade() -> None:
    pass
