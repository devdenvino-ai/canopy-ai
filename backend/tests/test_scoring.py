from __future__ import annotations

from app.db.models import Department, Person, Tribe
from app.services.scoring import (
    RuleData,
    compute_coverage,
    person_issues,
    plan_auto_matches,
    propose_candidates,
    rule_summary,
    score_candidate,
)


def _make_person(
    pid: str,
    name: str,
    tribe_id: str,
    level: int,
    location: str,
    skills: list[str],
    is_mentor: bool = False,
    is_reviewer: bool = False,
    mentor_id: str | None = None,
    reviewer_id: str | None = None,
) -> Person:
    return Person(
        id=pid,
        name=name,
        tribe_id=tribe_id,
        level=level,
        location=location,
        skills=skills,
        is_mentor=is_mentor,
        is_reviewer=is_reviewer,
        mentor_id=mentor_id,
        reviewer_id=reviewer_id,
    )


def test_l5_mentor_optional_coverage() -> None:
    tribes = [Tribe(id="t1", name="Core", department_id="d1")]
    people = [
        _make_person("p1", "Principal", "t1", 5, "London", ["Go"], is_mentor=True, reviewer_id="p2"),
        _make_person("p2", "Staff", "t1", 4, "London", ["Go"], mentor_id="p1", reviewer_id=None),
        _make_person("p3", "Junior", "t1", 1, "London", ["Go"], mentor_id=None, reviewer_id=None),
    ]
    assert person_issues(people[0]) == []
    assert person_issues(people[1]) == ["reviewer"]
    assert person_issues(people[2]) == ["mentor", "reviewer"]

    m_cov = compute_coverage(people, tribes, "mentor")
    r_cov = compute_coverage(people, tribes, "reviewer")
    assert m_cov == {"pct": 50, "covered": 1, "eligible": 2}
    assert r_cov == {"pct": 33, "covered": 1, "eligible": 3}


def test_score_candidate_formula_and_level_peak() -> None:
    rules = [
        RuleData(id="r1", enabled=True, rule_type="score", factor="skill", int_value=40),
        RuleData(id="r2", enabled=True, rule_type="score", factor="level", int_value=25),
        RuleData(id="r3", enabled=True, rule_type="score", factor="capacity", int_value=20),
        RuleData(id="r4", enabled=True, rule_type="score", factor="location", int_value=15),
        RuleData(id="r5", enabled=True, rule_type="min-level-gap", int_value=1),
        RuleData(id="r6", enabled=True, rule_type="max-assigns", int_value=4),
    ]
    member = _make_person("m", "Member", "t1", 2, "Berlin", ["Go", "SQL"])
    ideal = _make_person("c1", "Ideal", "t1", 3, "Berlin", ["Go", "SQL"], is_mentor=True)
    senior = _make_person("c2", "Senior", "t1", 5, "Berlin", ["Go", "SQL"], is_mentor=True)

    s_ideal = score_candidate(member, ideal, "mentor", rules, load=0)
    s_senior = score_candidate(member, senior, "mentor", rules, load=0)

    assert s_ideal["score"] == 100
    assert s_ideal["parts"] == {"skill": 1.0, "location": 1.0, "level": 1.0, "capacity": 1.0}
    assert s_senior["parts"]["level"] == 0.64
    assert s_ideal["score"] > s_senior["score"]
    assert "skills 40%" in rule_summary(rules, "mentor")


def test_constraint_relaxation_order() -> None:
    depts = [
        Department(id="d1", name="Eng", color="#2563EB"),
        Department(id="d2", name="Design", color="#C2410C"),
    ]
    tribes = [
        Tribe(id="t1", name="Core", department_id="d1"),
        Tribe(id="t2", name="Brand", department_id="d2"),
    ]
    member = _make_person("m", "M", "t1", 3, "London", ["React"])
    cand = _make_person("c", "C", "t2", 3, "Paris", ["Figma"], is_mentor=True)
    people = [member, cand]
    # Add dummy mentees to push cand over max_assigns=1
    m2 = _make_person("m2", "M2", "t2", 1, "Paris", ["Figma"], mentor_id="c")
    people.append(m2)

    rules = {
        "d1": {
            "mentor": [
                RuleData(id="1", enabled=True, rule_type="score", factor="skill", int_value=100),
                RuleData(id="2", enabled=True, rule_type="min-shared-skills", int_value=1),
                RuleData(id="3", enabled=True, rule_type="min-level-gap", int_value=2),
                RuleData(id="4", enabled=True, rule_type="same-department"),
                RuleData(id="5", enabled=True, rule_type="max-assigns", int_value=1),
            ],
            "reviewer": [],
        }
    }

    res = propose_candidates(people, tribes, depts, rules, member, "mentor")
    assert res["relaxed_all"] is True
    assert len(res["results"]) == 1
    assert res["results"][0]["relaxed"] == [
        "skill floor waived",
        "level gap waived",
        "same-dept waived",
        "capacity cap waived",
    ]


def test_auto_match_respects_simulated_capacity() -> None:
    depts = [Department(id="d1", name="Eng", color="#2563EB")]
    tribes = [Tribe(id="t1", name="Core", department_id="d1")]
    mentor_a = _make_person("ma", "Alice", "t1", 5, "London", ["Go"], is_mentor=True, reviewer_id="ma")
    mentor_b = _make_person("mb", "Bob", "t1", 4, "Paris", ["Go"], is_mentor=True, mentor_id="ma", reviewer_id="ma")
    junior_1 = _make_person("j1", "J1", "t1", 1, "London", ["Go"], reviewer_id="ma")
    junior_2 = _make_person("j2", "J2", "t1", 2, "London", ["Go"], reviewer_id="ma")

    rules = {
        "d1": {
            "mentor": [
                RuleData(id="1", enabled=True, rule_type="score", factor="location", int_value=100),
                RuleData(id="2", enabled=True, rule_type="max-assigns", int_value=1),
            ],
            "reviewer": [],
        }
    }
    planned, unmatched = plan_auto_matches(
        [mentor_a, mentor_b, junior_1, junior_2],
        tribes,
        depts,
        rules,
        role_scope="mentor",
    )
    assert unmatched == 0
    assert len(planned) == 2
    assigned_holders = {item["proposed"].id for item in planned}
    assert assigned_holders == {"ma", "mb"}
