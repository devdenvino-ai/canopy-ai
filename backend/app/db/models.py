from __future__ import annotations

from datetime import datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, utc_now


class Department(TimestampMixin, Base):
    __tablename__ = "departments"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(120), unique=True, nullable=False)
    color: Mapped[str] = mapped_column(String(16), nullable=False, default="#2563EB")
    lead_id: Mapped[str | None] = mapped_column(
        String(64),
        ForeignKey(
            "people.id",
            ondelete="SET NULL",
            use_alter=True,
            name="fk_departments_lead_id",
        ),
        nullable=True,
    )

    tribes: Mapped[list["Tribe"]] = relationship(
        back_populates="department",
        cascade="all, delete-orphan",
    )
    rules: Mapped[list["DepartmentRule"]] = relationship(
        back_populates="department",
        cascade="all, delete-orphan",
        order_by="DepartmentRule.position",
    )


class Tribe(TimestampMixin, Base):
    __tablename__ = "tribes"
    __table_args__ = (
        UniqueConstraint("department_id", "name", name="uq_tribes_department_name"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    department_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("departments.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    lead_id: Mapped[str | None] = mapped_column(
        String(64),
        ForeignKey(
            "people.id",
            ondelete="SET NULL",
            use_alter=True,
            name="fk_tribes_lead_id",
        ),
        nullable=True,
    )

    department: Mapped[Department] = relationship(back_populates="tribes")
    people: Mapped[list["Person"]] = relationship(
        back_populates="tribe",
        foreign_keys="Person.tribe_id",
    )


class Person(TimestampMixin, Base):
    __tablename__ = "people"
    __table_args__ = (
        CheckConstraint("level >= 1 AND level <= 5", name="ck_people_level_range"),
        CheckConstraint(
            "mentor_id IS NULL OR mentor_id <> id",
            name="ck_people_no_self_mentor",
        ),
        CheckConstraint(
            "reviewer_id IS NULL OR reviewer_id <> id",
            name="ck_people_no_self_reviewer",
        ),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False, index=True)
    email: Mapped[str | None] = mapped_column(String(200), unique=True, nullable=True)
    title: Mapped[str | None] = mapped_column(String(120), nullable=True)
    tribe_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("tribes.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    level: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    location: Mapped[str] = mapped_column(String(120), nullable=False)
    skills: Mapped[list[str]] = mapped_column(
        ARRAY(String(64)),
        nullable=False,
        default=list,
    )
    is_mentor: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_reviewer: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    mentor_id: Mapped[str | None] = mapped_column(
        String(64),
        ForeignKey("people.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    reviewer_id: Mapped[str | None] = mapped_column(
        String(64),
        ForeignKey("people.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    tribe: Mapped[Tribe] = relationship(
        back_populates="people",
        foreign_keys=[tribe_id],
    )


class DepartmentRule(TimestampMixin, Base):
    __tablename__ = "department_rules"
    __table_args__ = (
        CheckConstraint("role IN ('mentor', 'reviewer')", name="ck_rules_role"),
        CheckConstraint(
            "rule_type IN ('score', 'min-level-gap', 'same-department', 'max-assigns', 'min-shared-skills')",
            name="ck_rules_type",
        ),
        CheckConstraint(
            "factor IS NULL OR factor IN ('skill', 'location', 'level', 'capacity')",
            name="ck_rules_factor",
        ),
        Index("ix_department_rules_dept_role_pos", "department_id", "role", "position"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    department_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("departments.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    role: Mapped[str] = mapped_column(String(16), nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    rule_type: Mapped[str] = mapped_column(String(32), nullable=False)
    factor: Mapped[str | None] = mapped_column(String(16), nullable=True)
    int_value: Mapped[int | None] = mapped_column(Integer, nullable=True)

    department: Mapped[Department] = relationship(back_populates="rules")


class ActivityLog(Base):
    __tablename__ = "activity_logs"
    __table_args__ = (
        CheckConstraint("tone IN ('success', 'info', 'warn')", name="ck_activity_tone"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    tone: Mapped[str] = mapped_column(String(16), nullable=False, default="info")
    category: Mapped[str] = mapped_column(String(32), nullable=False, default="general")
    text: Mapped[str] = mapped_column(Text, nullable=False)
    entity_type: Mapped[str | None] = mapped_column(String(32), nullable=True)
    entity_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        nullable=False,
        index=True,
    )
