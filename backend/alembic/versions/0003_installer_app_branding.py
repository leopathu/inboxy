"""Installer status and custom application logo columns.

Revision ID: 0003_installer_app_branding
Revises: 0002_section3_enhancements
Create Date: 2026-12-16
"""
from __future__ import annotations

from alembic import op

from app.db.migrations import _apply_0003_installer_app_branding

revision = "0003_installer_app_branding"
down_revision = "0002_section3_enhancements"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    _apply_0003_installer_app_branding(bind.engine)


def downgrade() -> None:
    pass
