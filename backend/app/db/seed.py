from __future__ import annotations

import re
import unicodedata
from datetime import datetime, timedelta, timezone

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.db.models import ActivityLog, Department, DepartmentRule, Person, Tribe
from app.db.session import SessionLocal

LEVEL_TITLES: dict[str, dict[int, str]] = {
    "dept-eng": {
        1: "Software Engineer I",
        2: "Software Engineer II",
        3: "Senior Engineer",
        4: "Staff Engineer",
        5: "Principal Engineer",
    },
    "dept-design": {
        1: "Associate Designer",
        2: "Product Designer",
        3: "Senior Designer",
        4: "Staff Designer",
        5: "Principal Designer",
    },
    "dept-data": {
        1: "Junior Data Analyst",
        2: "Data Engineer II",
        3: "Senior Data Scientist",
        4: "Staff ML Engineer",
        5: "Principal AI Architect",
    },
    "dept-growth": {
        1: "Growth Associate",
        2: "Growth Specialist",
        3: "Senior Growth Manager",
        4: "Staff Growth Lead",
        5: "Director of Growth",
    },
    "dept-cs": {
        1: "CS Associate",
        2: "Customer Success Manager",
        3: "Senior Enterprise CSM",
        4: "Staff Solutions Lead",
        5: "VP Customer Success",
    },
}


def _slugify_email(name: str) -> str:
    normalized = unicodedata.normalize("NFKD", name)
    ascii_str = normalized.encode("ascii", "ignore").decode("ascii").lower()
    cleaned = re.sub(r"[^a-z0-9\s]", "", ascii_str)
    parts = [p for p in cleaned.split() if p]
    return f"{'.'.join(parts)}@canopy.io"


DEFAULT_DEPARTMENTS: list[dict[str, str]] = [
    {"id": "dept-eng", "name": "Engineering", "color": "#2563EB", "lead_id": "e01"},
    {"id": "dept-design", "name": "Design", "color": "#C2410C", "lead_id": "d01"},
    {"id": "dept-data", "name": "Data & AI", "color": "#0891B2", "lead_id": "a01"},
    {"id": "dept-growth", "name": "Growth & Marketing", "color": "#BE185D", "lead_id": "g01"},
    {"id": "dept-cs", "name": "Customer Success", "color": "#0D6E52", "lead_id": "c01"},
]

DEFAULT_TRIBES: list[dict[str, str]] = [
    {"id": "t-pay", "name": "Payments", "department_id": "dept-eng", "lead_id": "e01"},
    {"id": "t-plat", "name": "Platform", "department_id": "dept-eng", "lead_id": "e08"},
    {"id": "t-mob", "name": "Mobile", "department_id": "dept-eng", "lead_id": "e14"},
    {"id": "t-pd", "name": "Product Design", "department_id": "dept-design", "lead_id": "d01"},
    {"id": "t-brand", "name": "Brand", "department_id": "dept-design", "lead_id": "d08"},
    {"id": "t-ml", "name": "ML Platform", "department_id": "dept-data", "lead_id": "a01"},
    {"id": "t-ana", "name": "Analytics", "department_id": "dept-data", "lead_id": "a08"},
    {"id": "t-acq", "name": "Acquisition", "department_id": "dept-growth", "lead_id": "g01"},
    {"id": "t-lc", "name": "Lifecycle", "department_id": "dept-growth", "lead_id": "g05"},
    {"id": "t-ecs", "name": "Enterprise CS", "department_id": "dept-cs", "lead_id": "c01"},
]

TRIBE_TO_DEPT: dict[str, str] = {t["id"]: t["department_id"] for t in DEFAULT_TRIBES}

# (id, name, tribe_id, level, location, skills, is_mentor, is_reviewer, mentor_id, reviewer_id)
DEFAULT_PEOPLE: list[tuple[str, str, str, int, str, list[str], bool, bool, str | None, str | None]] = [
    # Engineering · Payments
    ("e01", "Priya Sharma", "t-pay", 5, "Bengaluru", ["Go", "PostgreSQL", "System Design", "Kubernetes"], True, True, None, None),
    ("e02", "Arjun Mehta", "t-pay", 3, "Bengaluru", ["TypeScript", "React", "GraphQL"], False, False, "e01", "e05"),
    ("e03", "Sofia Petrova", "t-pay", 2, "Berlin", ["Node.js", "PostgreSQL", "CI/CD"], False, False, "e07", "e01"),
    ("e04", "Daniel Okafor", "t-pay", 4, "London", ["Go", "AWS", "Kubernetes"], True, True, "e01", "e10"),
    ("e05", "Hannah Weber", "t-pay", 4, "Berlin", ["TypeScript", "System Design", "Security"], False, True, "e01", "e04"),
    ("e06", "Lucas Silva", "t-pay", 1, "São Paulo", ["React", "TypeScript", "Node.js"], False, False, None, None),
    ("e07", "Meera Nair", "t-pay", 4, "Bengaluru", ["Go", "PostgreSQL", "CI/CD"], True, False, "e01", "e05"),
    # Engineering · Platform
    ("e08", "Tomás Rivera", "t-plat", 5, "Toronto", ["Rust", "Kubernetes", "System Design"], True, True, None, None),
    ("e09", "Grace Liu", "t-plat", 3, "New York", ["React", "TypeScript", "GraphQL", "CI/CD"], True, False, "e08", "e05"),
    ("e10", "Viktor Hansen", "t-plat", 4, "London", ["Go", "Rust", "AWS"], False, True, "e08", "e01"),
    ("e11", "Aisha Khan", "t-plat", 2, "Bengaluru", ["Node.js", "PostgreSQL", "CI/CD"], False, False, None, "e10"),
    ("e12", "Mateusz Kowalski", "t-plat", 3, "Berlin", ["Kubernetes", "AWS", "Go"], False, False, "e08", "e10"),
    ("e13", "Nia Douglas", "t-plat", 1, "New York", ["TypeScript", "React"], False, False, "e09", "e08"),
    # Engineering · Mobile
    ("e14", "Kenji Watanabe", "t-mob", 4, "Singapore", ["React", "TypeScript", "CI/CD"], True, False, "e08", "e10"),
    ("e15", "Inês Almeida", "t-mob", 2, "São Paulo", ["React", "TypeScript", "GraphQL"], False, False, "e14", "e05"),
    ("e16", "Owen Murphy", "t-mob", 3, "London", ["TypeScript", "Node.js", "CI/CD"], False, False, "e14", "e01"),
    ("e17", "Zanele Dube", "t-mob", 5, "Bengaluru", ["System Design", "Security", "Go"], False, True, None, None),
    # Design · Product Design
    ("d01", "Camille Fournier", "t-pd", 5, "Paris", ["Design Systems", "Figma", "Accessibility"], True, True, None, None),
    ("d02", "Ravi Patel", "t-pd", 3, "Bengaluru", ["Figma", "Prototyping", "Motion"], False, False, "d01", "d05"),
    ("d03", "Elsa Lindqvist", "t-pd", 4, "London", ["User Research", "Figma", "Accessibility"], True, True, "d01", "d05"),
    ("d04", "Marco Bianchi", "t-pd", 2, "Berlin", ["Figma", "Illustration", "Branding"], False, False, None, "d03"),
    ("d05", "Yuki Tanaka", "t-pd", 4, "Singapore", ["Design Systems", "Prototyping", "Figma"], True, True, "d01", "d03"),
    ("d06", "Amara Osei", "t-pd", 1, "London", ["Figma", "User Research"], False, False, "d03", "d01"),
    ("d07", "Leo Virtanen", "t-pd", 3, "Toronto", ["Motion", "Illustration", "Prototyping"], False, False, "d05", "d01"),
    # Design · Brand
    ("d08", "Noor Haddad", "t-brand", 4, "Berlin", ["Branding", "Illustration", "Motion"], True, True, "d03", "d01"),
    ("d09", "Felix Braun", "t-brand", 2, "Berlin", ["Branding", "Figma", "Illustration"], False, False, "d08", "d01"),
    ("d10", "Talia Cohen", "t-brand", 3, "New York", ["Branding", "Motion", "Accessibility"], False, False, "d08", "d03"),
    ("d11", "June Park", "t-brand", 1, "Singapore", ["Illustration", "Figma"], False, False, None, "d08"),
    # Data & AI · ML Platform
    ("a01", "Dmitri Volkov", "t-ml", 5, "Berlin", ["Python", "MLOps", "Spark", "LLMs"], True, True, None, None),
    ("a02", "Fatima Zahra", "t-ml", 3, "Toronto", ["Python", "LLMs", "Airflow"], False, False, "a01", "a06"),
    ("a03", "Samuel Mensah", "t-ml", 4, "London", ["Spark", "Kafka", "Airflow"], True, True, "a01", "a06"),
    ("a04", "Hana Kobayashi", "t-ml", 2, "Singapore", ["Python", "SQL", "dbt"], False, False, None, "a03"),
    ("a05", "Piotr Nowak", "t-ml", 3, "Berlin", ["MLOps", "Python", "Kafka"], False, False, "a01", "a03"),
    ("a06", "Alice Beaumont", "t-ml", 4, "Paris", ["LLMs", "Python", "Statistics"], False, True, "a01", "a03"),
    ("a07", "Omar Fadel", "t-ml", 1, "New York", ["SQL", "Python", "Statistics"], False, False, "a03", "a06"),
    # Data & AI · Analytics
    ("a08", "Beatriz Costa", "t-ana", 4, "São Paulo", ["dbt", "SQL", "Looker", "Statistics"], True, True, "a01", "a06"),
    ("a09", "Noah Fischer", "t-ana", 3, "Berlin", ["SQL", "Looker", "Airflow"], False, False, "a11", "a03"),
    ("a10", "Ivy Chen", "t-ana", 2, "Toronto", ["SQL", "dbt", "Statistics"], False, False, "a08", "a11"),
    ("a11", "Kwame Boateng", "t-ana", 5, "London", ["Spark", "SQL", "Statistics"], True, True, None, None),
    ("a12", "Léa Moreau", "t-ana", 1, "Paris", ["SQL", "Looker"], False, False, None, "a08"),
    # Growth & Marketing · Acquisition
    ("g01", "Maya Krishnan", "t-acq", 5, "Bengaluru", ["SEO", "Analytics", "Copywriting"], True, True, None, None),
    ("g02", "Jonas Berg", "t-acq", 3, "Berlin", ["SEO", "Analytics"], False, False, "g01", "g04"),
    ("g03", "Tessa Varga", "t-acq", 2, "London", ["Copywriting", "SEO"], False, False, "g01", "g05"),
    ("g04", "Omar Aziz", "t-acq", 4, "London", ["Analytics", "SQL", "SEO"], False, True, "g01", "g05"),
    ("g09", "Amelie Fontaine", "t-acq", 1, "Paris", ["Copywriting"], False, False, None, "g01"),
    # Growth & Marketing · Lifecycle
    ("g05", "Léonie Marchand", "t-lc", 5, "Paris", ["Email", "Lifecycle", "Analytics"], True, True, None, None),
    ("g06", "David Kim", "t-lc", 3, "New York", ["Email", "Lifecycle"], False, False, "g05", "g04"),
    ("g07", "Sofia Reyes", "t-lc", 2, "São Paulo", ["Lifecycle", "Copywriting"], False, False, "g05", "g04"),
    ("g08", "Ethan Cole", "t-lc", 4, "Toronto", ["Analytics", "Email", "SQL"], False, True, "g05", None),
    # Customer Success · Enterprise CS
    ("c01", "Nadia Karim", "t-ecs", 5, "Toronto", ["Account Mgmt", "SQL", "Analytics"], True, True, None, None),
    ("c02", "Ben Carter", "t-ecs", 3, "New York", ["Account Mgmt", "Analytics"], False, False, "c01", "c04"),
    ("c03", "Ingrid Solberg", "t-ecs", 2, "London", ["Account Mgmt", "Copywriting"], False, False, "c01", "c04"),
    ("c04", "Raul Mendes", "t-ecs", 4, "São Paulo", ["SQL", "Analytics", "Account Mgmt"], False, True, "c01", None),
    ("c05", "Hana Suzuki", "t-ecs", 3, "Singapore", ["Analytics", "SQL"], False, False, "c01", "c04"),
    ("c06", "George Papadopoulos", "t-ecs", 1, "Berlin", ["Account Mgmt"], False, False, None, "c01"),
    ("c07", "Clara Jensen", "t-ecs", 4, "Berlin", ["Account Mgmt", "Analytics", "SQL"], True, False, "c01", "c04"),
]

# Rule definitions: (role, rule_type, factor, int_value)
DEFAULT_RULES: dict[str, list[tuple[str, str, str | None, int | None]]] = {
    "dept-eng": [
        ("mentor", "score", "skill", 40),
        ("mentor", "score", "level", 25),
        ("mentor", "score", "capacity", 20),
        ("mentor", "score", "location", 15),
        ("mentor", "min-level-gap", None, 1),
        ("mentor", "same-department", None, None),
        ("mentor", "max-assigns", None, 4),
        ("reviewer", "score", "skill", 45),
        ("reviewer", "score", "capacity", 30),
        ("reviewer", "score", "level", 15),
        ("reviewer", "score", "location", 10),
        ("reviewer", "max-assigns", None, 8),
    ],
    "dept-design": [
        ("mentor", "score", "skill", 45),
        ("mentor", "score", "level", 20),
        ("mentor", "score", "capacity", 20),
        ("mentor", "score", "location", 15),
        ("mentor", "min-level-gap", None, 1),
        ("mentor", "min-shared-skills", None, 1),
        ("mentor", "max-assigns", None, 3),
        ("reviewer", "score", "skill", 50),
        ("reviewer", "score", "capacity", 30),
        ("reviewer", "score", "level", 10),
        ("reviewer", "score", "location", 10),
        ("reviewer", "max-assigns", None, 8),
    ],
    "dept-data": [
        ("mentor", "score", "skill", 35),
        ("mentor", "score", "level", 25),
        ("mentor", "score", "location", 20),
        ("mentor", "score", "capacity", 20),
        ("mentor", "min-level-gap", None, 2),
        ("mentor", "same-department", None, None),
        ("mentor", "max-assigns", None, 5),
        ("reviewer", "score", "skill", 40),
        ("reviewer", "score", "capacity", 30),
        ("reviewer", "score", "location", 15),
        ("reviewer", "score", "level", 15),
        ("reviewer", "max-assigns", None, 8),
    ],
    "dept-growth": [
        ("mentor", "score", "skill", 45),
        ("mentor", "score", "location", 20),
        ("mentor", "score", "level", 15),
        ("mentor", "score", "capacity", 20),
        ("mentor", "min-level-gap", None, 1),
        ("mentor", "max-assigns", None, 3),
        ("reviewer", "score", "skill", 40),
        ("reviewer", "score", "capacity", 30),
        ("reviewer", "score", "location", 15),
        ("reviewer", "score", "level", 15),
        ("reviewer", "max-assigns", None, 6),
    ],
    "dept-cs": [
        ("mentor", "score", "location", 30),
        ("mentor", "score", "skill", 30),
        ("mentor", "score", "level", 20),
        ("mentor", "score", "capacity", 20),
        ("mentor", "min-level-gap", None, 1),
        ("mentor", "same-department", None, None),
        ("mentor", "max-assigns", None, 4),
        ("reviewer", "score", "skill", 45),
        ("reviewer", "score", "capacity", 30),
        ("reviewer", "score", "level", 15),
        ("reviewer", "score", "location", 10),
        ("reviewer", "max-assigns", None, 8),
    ],
}

BALANCED_DEFAULT_RULES: list[tuple[str, str, str | None, int | None]] = [
    ("mentor", "score", "skill", 40),
    ("mentor", "score", "level", 25),
    ("mentor", "score", "capacity", 20),
    ("mentor", "score", "location", 15),
    ("mentor", "min-level-gap", None, 1),
    ("mentor", "same-department", None, None),
    ("mentor", "max-assigns", None, 4),
    ("reviewer", "score", "skill", 45),
    ("reviewer", "score", "capacity", 30),
    ("reviewer", "score", "level", 15),
    ("reviewer", "score", "location", 10),
    ("reviewer", "max-assigns", None, 8),
]


def build_default_rules_for_department(dept_id: str, id_prefix: str | None = None) -> list[DepartmentRule]:
    specs = DEFAULT_RULES.get(dept_id, BALANCED_DEFAULT_RULES)
    pos_counter: dict[str, int] = {"mentor": 0, "reviewer": 0}
    rules: list[DepartmentRule] = []
    for idx, (role, rule_type, factor, int_value) in enumerate(specs, start=1):
        position = pos_counter[role]
        pos_counter[role] += 1
        rule_id = f"{id_prefix or dept_id}-r{idx}"
        rules.append(
            DepartmentRule(
                id=rule_id,
                department_id=dept_id,
                role=role,
                position=position,
                enabled=True,
                rule_type=rule_type,
                factor=factor,
                int_value=int_value,
            )
        )
    return rules


def seed_database(db: Session, force_reset: bool = False) -> bool:
    """Seed baseline departments, tribes, people, rules, and activity logs.

    Returns True if data was inserted, False if skipped (already seeded and not force_reset).
    """
    existing = db.execute(select(Department.id).limit(1)).scalar_one_or_none()
    if existing is not None and not force_reset:
        return False

    if force_reset:
        # Null out circular/self foreign keys before deleting rows
        db.execute(update(Department).values(lead_id=None))
        db.execute(update(Tribe).values(lead_id=None))
        db.execute(update(Person).values(mentor_id=None, reviewer_id=None))
        db.flush()

        db.query(ActivityLog).delete(synchronize_session=False)
        db.query(DepartmentRule).delete(synchronize_session=False)
        db.query(Person).delete(synchronize_session=False)
        db.query(Tribe).delete(synchronize_session=False)
        db.query(Department).delete(synchronize_session=False)
        db.flush()

    # Step 1: Insert departments with lead_id=None
    dept_objs: dict[str, Department] = {}
    for d in DEFAULT_DEPARTMENTS:
        obj = Department(id=d["id"], name=d["name"], color=d["color"], lead_id=None)
        db.add(obj)
        dept_objs[d["id"]] = obj
    db.flush()

    # Step 2: Insert tribes with lead_id=None
    tribe_objs: dict[str, Tribe] = {}
    for t in DEFAULT_TRIBES:
        obj = Tribe(id=t["id"], name=t["name"], department_id=t["department_id"], lead_id=None)
        db.add(obj)
        tribe_objs[t["id"]] = obj
    db.flush()

    # Step 3: Insert people with mentor_id=None, reviewer_id=None
    person_objs: dict[str, Person] = {}
    for row in DEFAULT_PEOPLE:
        pid, name, tribe_id, level, location, skills, is_mentor, is_reviewer, _, _ = row
        dept_id = TRIBE_TO_DEPT[tribe_id]
        title = LEVEL_TITLES.get(dept_id, {}).get(level, f"Level {level} Member")
        obj = Person(
            id=pid,
            name=name,
            email=_slugify_email(name),
            title=title,
            tribe_id=tribe_id,
            level=level,
            location=location,
            skills=list(skills),
            is_mentor=is_mentor,
            is_reviewer=is_reviewer,
            mentor_id=None,
            reviewer_id=None,
        )
        db.add(obj)
        person_objs[pid] = obj
    db.flush()

    # Step 4: Wire mentor_id, reviewer_id, and department/tribe leads
    for row in DEFAULT_PEOPLE:
        pid, _, _, _, _, _, _, _, mentor_id, reviewer_id = row
        person_objs[pid].mentor_id = mentor_id
        person_objs[pid].reviewer_id = reviewer_id

    for d in DEFAULT_DEPARTMENTS:
        dept_objs[d["id"]].lead_id = d["lead_id"]

    for t in DEFAULT_TRIBES:
        tribe_objs[t["id"]].lead_id = t["lead_id"]

    # Step 5: Insert per-department rules preserving explicit positions
    seq = 0
    for d in DEFAULT_DEPARTMENTS:
        specs = DEFAULT_RULES[d["id"]]
        pos_counter: dict[str, int] = {"mentor": 0, "reviewer": 0}
        for role, rule_type, factor, int_value in specs:
            seq += 1
            pos = pos_counter[role]
            pos_counter[role] += 1
            db.add(
                DepartmentRule(
                    id=f"seed-r{seq}",
                    department_id=d["id"],
                    role=role,
                    position=pos,
                    enabled=True,
                    rule_type=rule_type,
                    factor=factor,
                    int_value=int_value,
                )
            )

    # Step 6: Baseline audit logs
    now = datetime.now(timezone.utc)
    baseline_activity = [
        ActivityLog(
            id="act-3",
            tone="success",
            category="assignment",
            text="Beatriz Costa assigned as mentor of Ivy Chen",
            entity_type="person",
            entity_id="a10",
            created_at=now - timedelta(minutes=42),
        ),
        ActivityLog(
            id="act-2",
            tone="info",
            category="rule",
            text="Data & AI configured a +2 minimum level gap for mentors",
            entity_type="department",
            entity_id="dept-data",
            created_at=now - timedelta(minutes=130),
        ),
        ActivityLog(
            id="act-1",
            tone="info",
            category="organization",
            text="Customer Success department onboarded into Canopy",
            entity_type="department",
            entity_id="dept-cs",
            created_at=now - timedelta(minutes=300),
        ),
    ]
    if force_reset:
        baseline_activity.insert(
            0,
            ActivityLog(
                id=f"act-reset-{int(now.timestamp() * 1000)}",
                tone="info",
                category="system",
                text="Demo workspace restored to baseline",
                entity_type="system",
                entity_id=None,
                created_at=now,
            ),
        )
    db.add_all(baseline_activity)
    db.commit()
    return True


def main() -> None:
    with SessionLocal() as db:
        inserted = seed_database(db, force_reset=False)
        print("Seeded Canopy baseline data." if inserted else "Database already seeded; skipped.")


if __name__ == "__main__":
    main()
