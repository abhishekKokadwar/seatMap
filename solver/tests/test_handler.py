"""Integration: JSON event -> handler -> solver -> checker -> JSON response."""

import json
from pathlib import Path

import pytest

from api.seatmap_core.budget import MAX_TIME_LIMIT
from handler import handler, parse
from seating.check import violations
from seating.domain import Result

EXAMPLE = json.loads((Path(__file__).parent / "data" / "worked_example.json").read_text())


def roundtrip(payload):
    # Lambda delivers JSON and must return JSON-serialisable output.
    return json.loads(json.dumps(handler(json.loads(json.dumps(payload)))))


def test_worked_example():
    out = roundtrip(EXAMPLE)
    assert out["status"] == "optimal"
    assert out["penalty"] == 1
    assert out["assignment"]["rohan"] == "T2"
    assert out["assignment"]["nani"] == out["assignment"]["dada"] == out["assignment"]["meera"]


def test_infeasible_returns_explanation():
    payload = {**EXAMPLE, "tables": [{"id": "T1", "seats": 10}]}
    out = roundtrip(payload)
    assert out["status"] == "infeasible"
    assert out["assignment"] == {}
    assert any("wheelchair" in m for m in out["messages"])


@pytest.mark.parametrize(
    "payload, text",
    [
        ({"tables": []}, "malformed input"),
        ({**EXAMPLE, "guests": [{"id": "a", "vip": True}]}, "unknown guest fields: ['vip']"),
        ({**EXAMPLE, "apart": [["arun"]]}, "pairs"),
        ({**EXAMPLE, "apart": [["arun", "ghost"]]}, "unknown guests"),
        ({**EXAMPLE, "time_limit": None}, "time_limit"),
        ({**EXAMPLE, "time_limit": "soon"}, "time_limit"),
    ],
)
def test_bad_input_is_rejected_not_crashed(payload, text):
    out = roundtrip(payload)
    assert out["status"] == "invalid"
    assert any(text in m for m in out["messages"]), out["messages"]


@pytest.mark.parametrize("given, used", [(10_000, MAX_TIME_LIMIT), (0, 1.0), (-5, 1.0), (15, 15.0)])
def test_time_limit_is_clamped(given, used):
    assert parse({**EXAMPLE, "time_limit": given})[1] == used


def test_handler_repair_reports_moves_separately_from_preferences():
    before = roundtrip(EXAMPLE)["assignment"]
    result = roundtrip(EXAMPLE | {"previous": before})
    assert result["moves"] == 0 and result["minimum_moves_proven"]
    assert result["penalty"] == 1
    assert result["hard_rule_violations"] == 0
    assert result["solve_seconds"] >= 0
    assert roundtrip(EXAMPLE | {"previous": []})["status"] == "invalid"


def test_real_repair_of_the_published_demo():
    path = Path(__file__).resolve().parents[2] / "frontend/src/demo/scenario.json"
    scenario = json.loads(path.read_text(encoding="utf-8"))
    guests = scenario["guests"]
    sister = next(g["id"] for g in guests if g["name"] == "Shanti Sharma")
    previous = scenario["v1"]["assignment"]
    payload = {
        "guests": [g for g in guests if g["id"] != scenario["blocked_request"]],
        "tables": scenario["tables"],
        "previous": previous,
        "locks": {sister: "T03"},
        "together": [["n1", sister]],
        "apart": [["g012", "g016"]],
        "time_limit": 20,
    }
    result = roundtrip(payload)
    after = result["assignment"]
    assert len(after) == 400
    assert set(after) - set(previous) == set(scenario["late_rsvp"])
    assert [(t, after[g]) for g, t in previous.items() if after[g] != t] == [("T03", "T12")]
    assert result["moves"] == 1 and result["minimum_moves_proven"]
    recorded = scenario["v2"]
    assert not violations(parse(payload)[0], recorded["assignment"])
    assert recorded["minimumMovesProven"] == result["minimum_moves_proven"]
    assert (
        recorded["moves"]
        == result["moves"]
        == sum(recorded["assignment"][g] != t for g, t in previous.items())
    )
    assert result["hard_rule_violations"] == 0
    assert result["solve_seconds"] > 0
    blocked = roundtrip(payload | {"guests": guests, "previous": after})
    assert "hard_rule_violations" not in blocked
    assert blocked["status"] == "infeasible" and blocked["assignment"] == {}
    assert any("wheelchair" in message for message in blocked["messages"])

    target = scenario["recovery"]["table"]
    tables = [
        t | {"wheelchair_spaces": t["wheelchair_spaces"] + 1} if t["id"] == target else t
        for t in scenario["tables"]
    ]
    recovered = roundtrip(
        payload | {"guests": guests, "previous": recorded["assignment"], "tables": tables}
    )
    assert recovered["assignment"] == recorded["assignment"] | {scenario["blocked_request"]: target}
    assert recovered["moves"] == recovered["hard_rule_violations"] == 0


@pytest.mark.parametrize("repair", [False, True])
@pytest.mark.parametrize(
    ("kind", "field", "value"),
    [
        ("tables", "warm", "false"),
        ("tables", "seats", "2"),
        ("tables", "seats", True),
        ("tables", "seats", -1),
        ("tables", "wheelchair_spaces", 1.5),
        ("tables", "accessible", 0),
        ("tables", "draughty", None),
        ("tables", "id", " "),
        ("guests", "wheelchair", 1),
        ("guests", "needs_warm", "false"),
        ("guests", "needs_accessible", []),
        ("guests", "needs_draught_free", 0),
        ("guests", "prefers_warm", "yes"),
        ("guests", "id", 5),
    ],
)
def test_invalid_field_is_named_before_generation_or_repair(kind, field, value, repair):
    payload = {"guests": [{"id": "a"}], "tables": [{"id": "t", "seats": 2}]}
    payload[kind][0][field] = value
    if repair:
        payload["previous"] = {"a": "t"}
    result = roundtrip(payload)
    assert result["status"] == "invalid"
    assert result["assignment"] == {}
    assert f"{kind}[0].{field}" in result["messages"][0]


@pytest.mark.parametrize("previous", [{"": "T1"}, {"a": "  "}])
def test_repair_requires_nonempty_previous_ids(previous):
    result = roundtrip(EXAMPLE | {"previous": previous})
    assert result["status"] == "invalid"
    assert "previous" in result["messages"][0]


def test_lock_survives_generation_and_repair_even_when_a_move_would_improve_preferences():
    payload = {
        "guests": [{"id": "a", "prefers_warm": True}],
        "tables": [{"id": "cold", "seats": 1}, {"id": "warm", "seats": 2, "warm": True}],
        "locks": {"a": "cold"},
    }
    first = roundtrip(payload)
    assert first["assignment"] == {"a": "cold"}
    payload["guests"].append({"id": "b", "needs_warm": True})
    repaired = roundtrip(payload | {"previous": first["assignment"]})
    assert repaired["assignment"] == {"a": "cold", "b": "warm"}
    assert repaired["penalty"] == 1
    blocked = roundtrip(payload | {"previous": first["assignment"], "together": [["a", "b"]]})
    assert blocked["status"] == "infeasible" and blocked["assignment"] == {}


@pytest.mark.parametrize("given", [True, "15", float("nan"), float("inf")])
def test_invalid_time_limits_are_rejected(given):
    result = handler(EXAMPLE | {"time_limit": given})
    assert result["status"] == "invalid" and "time_limit" in result["messages"][0]


def test_handler_uses_api_default():
    assert parse({"guests": [], "tables": []})[1] == 10


@pytest.mark.parametrize("operation", ["solve", "repair"])
@pytest.mark.parametrize("status", ["feasible", "optimal"])
@pytest.mark.parametrize("assignment", [{}, {"a": "T1"}], ids=["empty", "partial"])
def test_success_requires_a_seat_for_every_guest(monkeypatch, operation, status, assignment):
    payload = {"guests": [{"id": "a"}, {"id": "b"}], "tables": [{"id": "T1", "seats": 2}]}
    if operation == "repair":
        payload["previous"] = {"a": "T1"}
    monkeypatch.setattr(f"handler.{operation}", lambda *_: Result(status, assignment, penalty=0))
    with pytest.raises(RuntimeError, match="H1 b: not seated"):
        handler(payload)


@pytest.mark.parametrize("status", ["unknown", "infeasible"])
def test_unsuccessful_run_can_return_an_empty_assignment(monkeypatch, status):
    monkeypatch.setattr("handler.solve", lambda *_: Result(status, messages=["No seating"]))
    response = roundtrip(EXAMPLE)
    assert response["status"] == status
    assert response["messages"] == ["No seating"]
    assert response["assignment"] == {}


def test_empty_guest_list_requires_no_assignments():
    response = roundtrip({"guests": [], "tables": []})
    assert response["status"] == "optimal"
    assert response["assignment"] == {}
