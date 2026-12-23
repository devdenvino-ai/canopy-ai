from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.models import Person, Tribe
from app.db.session import get_db
from app.schemas.models import (
    AssignmentRequest,
    AssignmentResponse,
    PersonCreate,
    PersonSchema,
    PersonUpdate,
    ToggleRoleRequest,
)
from app.services.repo import active_load, load_org_context, log_activity, new_id
from app.services.scoring import build_load_map, score_candidate

router = APIRouter(prefix="/people", tags=["people"])


def _normalize_skills(skills: list[str]) -> list[str]:
    seen: set[str] = set()
    cleaned: list[str] = []
    for raw in skills:
        val = raw.strip()
        if not val:
            continue
        key = val.lower()
        if key not in seen:
            seen.add(key)
            cleaned.append(val)
    return cleaned


@router.get("", response_model=list[PersonSchema])
def list_people(db: Session = Depends(get_db)) -> list[PersonSchema]:
    people = list(db.scalars(select(Person).order_by(Person.name)).all())
    return [PersonSchema.model_validate(p) for p in people]


@router.post("", response_model=PersonSchema, status_code=status.HTTP_201_CREATED)
def create_person(payload: PersonCreate, db: Session = Depends(get_db)) -> PersonSchema:
    tribe = db.get(Tribe, payload.tribe_id)
    if tribe is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tribe not found.")

    email = payload.email.strip().lower() if payload.email and payload.email.strip() else None
    if email is not None:
        dup = db.scalar(select(Person).where(func.lower(Person.email) == email))
        if dup is not None:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"Email '{email}' is already in use.")

    person = Person(
        id=new_id("p"),
        name=payload.name.strip(),
        email=email,
        title=payload.title.strip() if payload.title and payload.title.strip() else None,
        tribe_id=payload.tribe_id,
        level=payload.level,
        location=payload.location.strip(),
        skills=_normalize_skills(payload.skills),
        is_mentor=payload.is_mentor,
        is_reviewer=payload.is_reviewer,
    )
    db.add(person)
    log_activity(
        db,
        f"Added member {person.name} (L{person.level}) to {tribe.name}",
        tone="success",
        category="member",
        entity_type="person",
        entity_id=person.id,
    )
    db.commit()
    db.refresh(person)
    return PersonSchema.model_validate(person)


@router.get("/{person_id}", response_model=PersonSchema)
def get_person(person_id: str, db: Session = Depends(get_db)) -> PersonSchema:
    person = db.get(Person, person_id)
    if person is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Person not found.")
    return PersonSchema.model_validate(person)


@router.patch("/{person_id}", response_model=PersonSchema)
def update_person(person_id: str, payload: PersonUpdate, db: Session = Depends(get_db)) -> PersonSchema:
    person = db.get(Person, person_id)
    if person is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Person not found.")

    data = payload.model_dump(exclude_unset=True)

    if "tribe_id" in data and data["tribe_id"] is not None:
        if db.get(Tribe, data["tribe_id"]) is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tribe not found.")
        person.tribe_id = data["tribe_id"]

    if "email" in data:
        email = data["email"].strip().lower() if data["email"] and data["email"].strip() else None
        if email is not None:
            dup = db.scalar(select(Person).where(func.lower(Person.email) == email, Person.id != person_id))
            if dup is not None:
                raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"Email '{email}' is already in use.")
        person.email = email

    if "is_mentor" in data and data["is_mentor"] is False and person.is_mentor:
        load = active_load(db, person_id, "mentor")
        if load > 0:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"{person.name} still mentors {load} member(s). Reassign them before deactivating.",
            )

    if "is_reviewer" in data and data["is_reviewer"] is False and person.is_reviewer:
        load = active_load(db, person_id, "reviewer")
        if load > 0:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"{person.name} still reviews {load} member(s). Reassign them before deactivating.",
            )

    if "name" in data and data["name"] is not None:
        person.name = data["name"].strip()
    if "title" in data:
        person.title = data["title"].strip() if data["title"] and data["title"].strip() else None
    if "level" in data and data["level"] is not None:
        person.level = data["level"]
    if "location" in data and data["location"] is not None:
        person.location = data["location"].strip()
    if "skills" in data and data["skills"] is not None:
        person.skills = _normalize_skills(data["skills"])
    if "is_mentor" in data and data["is_mentor"] is not None:
        person.is_mentor = data["is_mentor"]
    if "is_reviewer" in data and data["is_reviewer"] is not None:
        person.is_reviewer = data["is_reviewer"]

    log_activity(
        db,
        f"Updated profile for {person.name}",
        tone="info",
        category="member",
        entity_type="person",
        entity_id=person.id,
    )
    db.commit()
    db.refresh(person)
    return PersonSchema.model_validate(person)


@router.delete("/{person_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_person(person_id: str, db: Session = Depends(get_db)) -> None:
    person = db.get(Person, person_id)
    if person is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Person not found.")
    name = person.name
    db.delete(person)
    log_activity(db, f"Removed member {name} from workspace", tone="warn", category="member", entity_type="person", entity_id=person_id)
    db.commit()


@router.put("/{person_id}/assignment", response_model=AssignmentResponse)
def assign_role(
    person_id: str,
    payload: AssignmentRequest,
    db: Session = Depends(get_db),
) -> AssignmentResponse:
    person = db.get(Person, person_id)
    if person is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Person not found.")

    score_value: int | None = None
    if payload.target_id is None:
        if payload.role == "mentor":
            person.mentor_id = None
        else:
            person.reviewer_id = None
        log_activity(
            db,
            f"{person.name}'s {payload.role} assignment was cleared",
            tone="warn",
            category="assignment",
            entity_type="person",
            entity_id=person.id,
        )
    else:
        if payload.target_id == person.id:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"A member cannot be assigned as their own {payload.role}.",
            )
        target = db.get(Person, payload.target_id)
        if target is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target holder not found.")
        if payload.role == "mentor" and not target.is_mentor:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"{target.name} is not active as a mentor.",
            )
        if payload.role == "reviewer" and not target.is_reviewer:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"{target.name} is not active as a reviewer.",
            )

        _, tribes, people, _, rules_data_by_dept = load_org_context(db)
        tribe_map = {t.id: t for t in tribes}
        dept_id = tribe_map[person.tribe_id].department_id
        items = rules_data_by_dept.get(dept_id, {}).get(payload.role, [])
        loads = build_load_map(people, payload.role)
        score_value = score_candidate(person, target, payload.role, items, loads.get(target.id, 0))["score"]

        if payload.role == "mentor":
            person.mentor_id = target.id
        else:
            person.reviewer_id = target.id

        log_activity(
            db,
            f"{target.name} assigned as {payload.role} of {person.name}",
            tone="success",
            category="assignment",
            entity_type="person",
            entity_id=person.id,
        )

    db.commit()
    db.refresh(person)
    return AssignmentResponse(
        person=PersonSchema.model_validate(person),
        role=payload.role,
        target_id=payload.target_id,
        score=score_value,
    )


@router.post("/{person_id}/toggle-role", response_model=PersonSchema)
def toggle_role(
    person_id: str,
    payload: ToggleRoleRequest,
    db: Session = Depends(get_db),
) -> PersonSchema:
    person = db.get(Person, person_id)
    if person is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Person not found.")

    currently_on = person.is_mentor if payload.role == "mentor" else person.is_reviewer
    if currently_on:
        load = active_load(db, person_id, payload.role)
        if load > 0:
            noun = "mentee" if payload.role == "mentor" else "review"
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"{person.name} still carries {load} {noun}{'s' if load > 1 else ''}. Reassign them first, then deactivate.",
            )

    now_on = not currently_on
    if payload.role == "mentor":
        person.is_mentor = now_on
    else:
        person.is_reviewer = now_on

    log_activity(
        db,
        f"{person.name} {'activated' if now_on else 'deactivated'} as a {payload.role}",
        tone="success" if now_on else "info",
        category="role",
        entity_type="person",
        entity_id=person.id,
    )
    db.commit()
    db.refresh(person)
    return PersonSchema.model_validate(person)
