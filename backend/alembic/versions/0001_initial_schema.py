"""Initial Inboxy schema baseline.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-16
"""
from __future__ import annotations

from alembic import op

from app.db.database import Base
from app.db.migrations import _apply_0001_legacy_columns
from app.models import admin as _admin_models  # noqa: F401

revision = "0001_initial_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    Base.metadata.create_all(bind=bind)
    _apply_0001_legacy_columns(bind.engine)


def downgrade() -> None:
    bind = op.get_bind()
    Base.metadata.drop_all(bind=bind)
