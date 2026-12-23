from __future__ import annotations

from fastapi.testclient import TestClient


def test_health_and_snapshot(client: TestClient) -> None:
    res = client.get("/api/v1/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok", "database": "connected"}

    snap = client.get("/api/v1/organization/snapshot")
    assert snap.status_code == 200
    body = snap.json()
    assert body["summary"]["totalDepartments"] == 5
    assert body["summary"]["totalTribes"] == 10
    assert body["summary"]["totalPeople"] == 56
    assert len(body["departments"]) == 5
    assert len(body["activity"]) >= 3


def test_department_tribe_person_crud_and_conflicts(client: TestClient) -> None:
    # Create department (auto-initializes rules)
    dept_res = client.post("/api/v1/departments", json={"name": "Security", "color": "#0F766E"})
    assert dept_res.status_code == 201
    dept = dept_res.json()
    assert len(dept["rules"]["mentor"]) > 0
    assert len(dept["rules"]["reviewer"]) > 0

    # Duplicate department -> 409
    dup_dept = client.post("/api/v1/departments", json={"name": "security", "color": "#0F766E"})
    assert dup_dept.status_code == 409

    # Create tribe
    tribe_res = client.post("/api/v1/tribes", json={"name": "AppSec", "departmentId": dept["id"]})
    assert tribe_res.status_code == 201
    tribe = tribe_res.json()

    # Create member
    person_res = client.post(
        "/api/v1/people",
        json={
            "name": "Elena Rostova",
            "email": "elena.rostova@canopy.io",
            "title": "Security Engineer",
            "tribeId": tribe["id"],
            "level": 3,
            "location": "London",
            "skills": ["Security", "Go", "go"],
            "isMentor": True,
            "isReviewer": False,
        },
    )
    assert person_res.status_code == 201
    person = person_res.json()
    assert person["skills"] == ["Security", "Go"]

    # Cannot delete tribe/dept with member
    assert client.delete(f"/api/v1/tribes/{tribe['id']}").status_code == 409
    assert client.delete(f"/api/v1/departments/{dept['id']}").status_code == 409

    # Delete member -> tribe -> department cleanly
    assert client.delete(f"/api/v1/people/{person['id']}").status_code == 204
    assert client.delete(f"/api/v1/tribes/{tribe['id']}").status_code == 204
    assert client.delete(f"/api/v1/departments/{dept['id']}").status_code == 204


def test_assignment_and_deactivation_guardrail(client: TestClient) -> None:
    # Self assignment rejected
    self_res = client.put("/api/v1/people/e01/assignment", json={"role": "mentor", "targetId": "e01"})
    assert self_res.status_code == 422

    # Valid assignment of mentor e01 -> e06 (Lucas Silva)
    assign_res = client.put("/api/v1/people/e06/assignment", json={"role": "mentor", "targetId": "e01"})
    assert assign_res.status_code == 200
    assert assign_res.json()["person"]["mentorId"] == "e01"
    assert isinstance(assign_res.json()["score"], int)

    # Guardrail: cannot deactivate e01 as mentor while carrying mentees
    toggle_res = client.post("/api/v1/people/e01/toggle-role", json={"role": "mentor"})
    assert toggle_res.status_code == 409
    assert "still carries" in toggle_res.json()["detail"]

    # Clear assignment
    clear_res = client.put("/api/v1/people/e06/assignment", json={"role": "mentor", "targetId": None})
    assert clear_res.status_code == 200
    assert clear_res.json()["person"]["mentorId"] is None


def test_rules_crud_copy_reorder_and_proposals(client: TestClient) -> None:
    # Add rule
    add_res = client.post(
        "/api/v1/departments/dept-eng/rules",
        json={"role": "mentor", "enabled": True, "metric": {"type": "min-shared-skills", "min": 1}},
    )
    assert add_res.status_code == 201
    new_rule = add_res.json()

    # Patch rule
    patch_res = client.patch(
        f"/api/v1/departments/dept-eng/rules/{new_rule['id']}",
        json={"enabled": False, "metric": {"type": "min-shared-skills", "min": 2}},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["enabled"] is False
    assert patch_res.json()["metric"]["min"] == 2

    # Reorder rules
    rules_res = client.get("/api/v1/departments/dept-eng/rules")
    mentor_ids = [r["id"] for r in rules_res.json()["mentor"]]
    reversed_ids = list(reversed(mentor_ids))
    reorder_res = client.put(
        "/api/v1/departments/dept-eng/rules/reorder",
        json={"role": "mentor", "ruleIds": reversed_ids},
    )
    assert reorder_res.status_code == 200
    assert [r["id"] for r in reorder_res.json()["mentor"]] == reversed_ids

    # Delete rule
    del_res = client.delete(f"/api/v1/departments/dept-eng/rules/{new_rule['id']}")
    assert del_res.status_code == 204

    # Copy rules from design -> eng
    copy_res = client.post(
        "/api/v1/departments/dept-eng/rules/copy",
        json={"fromDeptId": "dept-design", "role": "mentor"},
    )
    assert copy_res.status_code == 200
    assert len(copy_res.json()["mentor"]) == 7

    # Proposals + search
    prop_res = client.get("/api/v1/proposals/e06?role=mentor&q=Bengaluru")
    assert prop_res.status_code == 200
    prop = prop_res.json()
    assert prop["departmentId"] == "dept-eng"
    assert len(prop["top"]) > 0
    assert prop["searchResults"] is not None

    # Simulate with override
    sim_res = client.post(
        "/api/v1/proposals/simulate",
        json={
            "personId": "e06",
            "role": "mentor",
            "overrideRules": [{"enabled": True, "metric": {"type": "score", "factor": "location", "weight": 100}}],
        },
    )
    assert sim_res.status_code == 200
    assert "location 100%" in sim_res.json()["ruleSummary"]


def test_auto_match_activity_and_reset(client: TestClient) -> None:
    preview = client.post("/api/v1/proposals/auto-match/preview", json={"role": "both"})
    assert preview.status_code == 200
    items = preview.json()["items"]
    assert len(items) > 0

    payload = {
        "assignments": [
            {"personId": it["person"]["id"], "role": it["role"], "targetId": it["proposed"]["id"]}
            for it in items[:2]
        ]
    }
    apply_res = client.post("/api/v1/proposals/auto-match/apply", json=payload)
    assert apply_res.status_code == 200
    assert apply_res.json()["appliedCount"] == 2

    act_res = client.get("/api/v1/activity?tone=success&q=Auto-matched")
    assert act_res.status_code == 200
    assert act_res.json()["total"] == 1

    reset_res = client.post("/api/v1/admin/reset-demo")
    assert reset_res.status_code == 200
    assert reset_res.json()["summary"]["totalPeople"] == 56
    assert "restored to baseline" in reset_res.json()["activity"][0]["text"]
