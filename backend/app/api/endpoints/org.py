from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.models import Department, Person, Tribe
from app.db.seed import build_default_rules_for_department
from app.db.session import get_db
from app.schemas.models import (
    DepartmentCreate,
    DepartmentSchema,
    DepartmentUpdate,
    TribeCreate,
    TribeSchema,
    TribeUpdate,
)
from app.services.repo import log_activity, new_id, orm_dept_to_schema

router = APIRouter(tags=["organization"])


# ─────────────────────── Departments ───────────────────────


@router.get("/departments", response_model=list[DepartmentSchema])
def list_departments(db: Session = Depends(get_db)) -> list[DepartmentSchema]:
    depts = list(db.scalars(select(Department).order_by(Department.name)).all())
    return [orm_dept_to_schema(d, d.rules) for d in depts]


@router.post("/departments", response_model=DepartmentSchema, status_code=status.HTTP_201_CREATED)
def create_department(payload: DepartmentCreate, db: Session = Depends(get_db)) -> DepartmentSchema:
    existing = db.scalar(select(Department).where(func.lower(Department.name) == payload.name.strip().lower()))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Department '{payload.name.strip()}' already exists.",
        )

    if payload.lead_id is not None and db.get(Person, payload.lead_id) is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Selected lead does not exist.")

    dept_id = new_id("dept")
    dept = Department(
        id=dept_id,
        name=payload.name.strip(),
        color=payload.color,
        lead_id=payload.lead_id,
    )
    db.add(dept)
    db.flush()

    default_rules = build_default_rules_for_department(dept_id, id_prefix=dept_id)
    db.add_all(default_rules)

    log_activity(
        db,
        f"Created department {dept.name} with default mentor & reviewer policies",
        tone="success",
        category="organization",
        entity_type="department",
        entity_id=dept.id,
    )
    db.commit()
    db.refresh(dept)
    return orm_dept_to_schema(dept, dept.rules)


@router.patch("/departments/{dept_id}", response_model=DepartmentSchema)
def update_department(
    dept_id: str,
    payload: DepartmentUpdate,
    db: Session = Depends(get_db),
) -> DepartmentSchema:
    dept = db.get(Department, dept_id)
    if dept is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Department not found.")

    data = payload.model_dump(exclude_unset=True)
    if "name" in data and data["name"] is not None:
        new_name = data["name"].strip()
        dup = db.scalar(
            select(Department).where(
                func.lower(Department.name) == new_name.lower(),
                Department.id != dept_id,
            )
        )
        if dup is not None:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"Department '{new_name}' already exists.")
        dept.name = new_name

    if "color" in data and data["color"] is not None:
        dept.color = data["color"]

    if "lead_id" in data:
        lead_id = data["lead_id"]
        if lead_id is not None and db.get(Person, lead_id) is None:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Selected lead does not exist.")
        dept.lead_id = lead_id

    log_activity(
        db,
        f"Updated department {dept.name}",
        tone="info",
        category="organization",
        entity_type="department",
        entity_id=dept.id,
    )
    db.commit()
    db.refresh(dept)
    return orm_dept_to_schema(dept, dept.rules)


@router.delete("/departments/{dept_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_department(dept_id: str, db: Session = Depends(get_db)) -> None:
    dept = db.get(Department, dept_id)
    if dept is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Department not found.")

    member_count = db.scalar(
        select(func.count(Person.id)).join(Tribe, Person.tribe_id == Tribe.id).where(Tribe.department_id == dept_id)
    ) or 0
    if member_count > 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot delete {dept.name}: {member_count} member(s) still belong to its tribes.",
        )

    name = dept.name
    db.delete(dept)
    log_activity(db, f"Deleted department {name}", tone="warn", category="organization", entity_type="department", entity_id=dept_id)
    db.commit()


# ─────────────────────── Tribes ───────────────────────


@router.get("/tribes", response_model=list[TribeSchema])
def list_tribes(db: Session = Depends(get_db)) -> list[TribeSchema]:
    tribes = list(db.scalars(select(Tribe).order_by(Tribe.name)).all())
    return [TribeSchema.model_validate(t) for t in tribes]


@router.post("/tribes", response_model=TribeSchema, status_code=status.HTTP_201_CREATED)
def create_tribe(payload: TribeCreate, db: Session = Depends(get_db)) -> TribeSchema:
    dept = db.get(Department, payload.department_id)
    if dept is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Department not found.")

    dup = db.scalar(
        select(Tribe).where(
            Tribe.department_id == payload.department_id,
            func.lower(Tribe.name) == payload.name.strip().lower(),
        )
    )
    if dup is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Tribe '{payload.name.strip()}' already exists in {dept.name}.",
        )

    if payload.lead_id is not None and db.get(Person, payload.lead_id) is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Selected lead does not exist.")

    tribe = Tribe(
        id=new_id("t"),
        name=payload.name.strip(),
        department_id=payload.department_id,
        lead_id=payload.lead_id,
    )
    db.add(tribe)
    log_activity(
        db,
        f"Added tribe {tribe.name} to {dept.name}",
        tone="success",
        category="organization",
        entity_type="tribe",
        entity_id=tribe.id,
    )
    db.commit()
    db.refresh(tribe)
    return TribeSchema.model_validate(tribe)


@router.patch("/tribes/{tribe_id}", response_model=TribeSchema)
def update_tribe(tribe_id: str, payload: TribeUpdate, db: Session = Depends(get_db)) -> TribeSchema:
    tribe = db.get(Tribe, tribe_id)
    if tribe is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tribe not found.")

    data = payload.model_dump(exclude_unset=True)
    target_dept_id = data.get("department_id") or tribe.department_id
    if "department_id" in data and data["department_id"] is not None:
        if db.get(Department, target_dept_id) is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target department not found.")
        tribe.department_id = target_dept_id

    if "name" in data and data["name"] is not None:
        new_name = data["name"].strip()
        dup = db.scalar(
            select(Tribe).where(
                Tribe.department_id == target_dept_id,
                func.lower(Tribe.name) == new_name.lower(),
                Tribe.id != tribe_id,
            )
        )
        if dup is not None:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"Tribe '{new_name}' already exists in this department.")
        tribe.name = new_name

    if "lead_id" in data:
        lead_id = data["lead_id"]
        if lead_id is not None and db.get(Person, lead_id) is None:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Selected lead does not exist.")
        tribe.lead_id = lead_id

    log_activity(db, f"Updated tribe {tribe.name}", tone="info", category="organization", entity_type="tribe", entity_id=tribe.id)
    db.commit()
    db.refresh(tribe)
    return TribeSchema.model_validate(tribe)


@router.delete("/tribes/{tribe_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_tribe(tribe_id: str, db: Session = Depends(get_db)) -> None:
    tribe = db.get(Tribe, tribe_id)
    if tribe is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tribe not found.")

    member_count = db.scalar(select(func.count(Person.id)).where(Person.tribe_id == tribe_id)) or 0
    if member_count > 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot delete {tribe.name}: {member_count} member(s) still assigned.",
        )

    name = tribe.name
    db.delete(tribe)
    log_activity(db, f"Deleted tribe {name}", tone="warn", category="organization", entity_type="tribe", entity_id=tribe_id)
    db.commit()
