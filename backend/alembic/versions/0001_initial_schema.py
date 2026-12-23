"""Initial schema for Canopy mentorship operations

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-22 18:55:00.000000

"""
from __future__ import annotations

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0001_initial_schema"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "departments",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("name", sa.String(length=120), nullable=False, unique=True),
        sa.Column("color", sa.String(length=16), nullable=False, server_default="#2563EB"),
        sa.Column("lead_id", sa.String(length=64), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )

    op.create_table(
        "tribes",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("department_id", sa.String(length=64), nullable=False),
        sa.Column("lead_id", sa.String(length=64), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.ForeignKeyConstraint(
            ["department_id"],
            ["departments.id"],
            ondelete="CASCADE",
            name="fk_tribes_department_id",
        ),
        sa.UniqueConstraint("department_id", "name", name="uq_tribes_department_name"),
    )
    op.create_index("ix_tribes_department_id", "tribes", ["department_id"])

    op.create_table(
        "people",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("email", sa.String(length=200), nullable=True, unique=True),
        sa.Column("title", sa.String(length=120), nullable=True),
        sa.Column("tribe_id", sa.String(length=64), nullable=False),
        sa.Column("level", sa.SmallInteger(), nullable=False),
        sa.Column("location", sa.String(length=120), nullable=False),
        sa.Column(
            "skills",
            postgresql.ARRAY(sa.String(length=64)),
            nullable=False,
            server_default=sa.text("'{}'::varchar[]"),
        ),
        sa.Column("is_mentor", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("is_reviewer", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("mentor_id", sa.String(length=64), nullable=True),
        sa.Column("reviewer_id", sa.String(length=64), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.CheckConstraint("level >= 1 AND level <= 5", name="ck_people_level_range"),
        sa.CheckConstraint(
            "mentor_id IS NULL OR mentor_id <> id",
            name="ck_people_no_self_mentor",
        ),
        sa.CheckConstraint(
            "reviewer_id IS NULL OR reviewer_id <> id",
            name="ck_people_no_self_reviewer",
        ),
        sa.ForeignKeyConstraint(
            ["tribe_id"],
            ["tribes.id"],
            ondelete="RESTRICT",
            name="fk_people_tribe_id",
        ),
        sa.ForeignKeyConstraint(
            ["mentor_id"],
            ["people.id"],
            ondelete="SET NULL",
            name="fk_people_mentor_id",
        ),
        sa.ForeignKeyConstraint(
            ["reviewer_id"],
            ["people.id"],
            ondelete="SET NULL",
            name="fk_people_reviewer_id",
        ),
    )
    op.create_index("ix_people_name", "people", ["name"])
    op.create_index("ix_people_tribe_id", "people", ["tribe_id"])
    op.create_index("ix_people_mentor_id", "people", ["mentor_id"])
    op.create_index("ix_people_reviewer_id", "people", ["reviewer_id"])

    op.create_foreign_key(
        "fk_departments_lead_id",
        "departments",
        "people",
        ["lead_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_foreign_key(
        "fk_tribes_lead_id",
        "tribes",
        "people",
        ["lead_id"],
        ["id"],
        ondelete="SET NULL",
    )

    op.create_table(
        "department_rules",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("department_id", sa.String(length=64), nullable=False),
        sa.Column("role", sa.String(length=16), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("rule_type", sa.String(length=32), nullable=False),
        sa.Column("factor", sa.String(length=16), nullable=True),
        sa.Column("int_value", sa.Integer(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.CheckConstraint("role IN ('mentor', 'reviewer')", name="ck_rules_role"),
        sa.CheckConstraint(
            "rule_type IN ('score', 'min-level-gap', 'same-department', 'max-assigns', 'min-shared-skills')",
            name="ck_rules_type",
        ),
        sa.CheckConstraint(
            "factor IS NULL OR factor IN ('skill', 'location', 'level', 'capacity')",
            name="ck_rules_factor",
        ),
        sa.ForeignKeyConstraint(
            ["department_id"],
            ["departments.id"],
            ondelete="CASCADE",
            name="fk_department_rules_department_id",
        ),
    )
    op.create_index("ix_department_rules_department_id", "department_rules", ["department_id"])
    op.create_index(
        "ix_department_rules_dept_role_pos",
        "department_rules",
        ["department_id", "role", "position"],
    )

    op.create_table(
        "activity_logs",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("tone", sa.String(length=16), nullable=False, server_default="info"),
        sa.Column("category", sa.String(length=32), nullable=False, server_default="general"),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("entity_type", sa.String(length=32), nullable=True),
        sa.Column("entity_id", sa.String(length=64), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.CheckConstraint("tone IN ('success', 'info', 'warn')", name="ck_activity_tone"),
    )
    op.create_index("ix_activity_logs_created_at", "activity_logs", ["created_at"])


def downgrade() -> None:
    op.drop_index("ix_activity_logs_created_at", table_name="activity_logs")
    op.drop_table("activity_logs")

    op.drop_index("ix_department_rules_dept_role_pos", table_name="department_rules")
    op.drop_index("ix_department_rules_department_id", table_name="department_rules")
    op.drop_table("department_rules")

    op.drop_constraint("fk_tribes_lead_id", "tribes", type_="foreignkey")
    op.drop_constraint("fk_departments_lead_id", "departments", type_="foreignkey")

    op.drop_index("ix_people_reviewer_id", table_name="people")
    op.drop_index("ix_people_mentor_id", table_name="people")
    op.drop_index("ix_people_tribe_id", table_name="people")
    op.drop_index("ix_people_name", table_name="people")
    op.drop_table("people")

    op.drop_index("ix_tribes_department_id", table_name="tribes")
    op.drop_table("tribes")

    op.drop_table("departments")
