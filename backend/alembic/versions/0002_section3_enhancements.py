"""Brand SMTP mapping and A/B split testing columns.

Revision ID: 0002_section3_enhancements
Revises: 0001_initial_schema
Create Date: 2026-12-16
"""
from __future__ import annotations

from alembic import op

from app.db.migrations import _apply_0002_section3_enhancements

revision = "0002_section3_enhancements"
down_revision = "0001_initial_schema"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    _apply_0002_section3_enhancements(bind.engine)


def downgrade() -> None:
    pass
