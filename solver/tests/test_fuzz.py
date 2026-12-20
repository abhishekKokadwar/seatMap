"""Seeded random weddings and broken payloads: the solver must never crash, never return a
seating that breaks a rule, and every fix it offers for a clash must really work.

Judges will type things we never thought of; this throws a few hundred odd cases at the
real handler. Seeds are fixed, so a failure here always reproduces.
"""

import json
import random

import pytest

from handler import handler, parse
from seating.check import violations
from seating.explain import relax
from seating.model import solve

STATUSES = {"optimal", "feasible", "infeasible", "unknown", "invalid"}
NAMES = ["Dadi", "Nani", "Ravi", "Meera Shah", "Ö'Brien", "李明", "", "  ", "A" * 80, "Raj, Jr."]


def wedding(rng: random.Random) -> dict:
    """A small but nasty event: tight tables, many needs, tangled rules, odd names."""
    n_tables = rng.randint(1, 4)
    tables = [
        {
            "id": f"T{t}",
            "seats": rng.randint(0, 6),
            "wheelchair_spaces": rng.choice([0, 0, 1, 2]),
            "warm": rng.random() < 0.4,
            "draughty": rng.random() < 0.3,
            "accessible": rng.random() < 0.6,
        }
        for t in range(n_tables)
    ]
    guests = [
        {
            "id": f"g{i}",
            "name": rng.choice(NAMES),
            "household": rng.choice(["", "Sharma", "Iyer", "Gill", f"solo{i}"]),
            "wheelchair": rng.random() < 0.15,
            "needs_warm": rng.random() < 0.15,
            "needs_draught_free": rng.random() < 0.15,
            "needs_accessible": rng.random() < 0.15,
            "prefers_warm": rng.random() < 0.2,
        }
        for i in range(rng.randint(0, 16))
    ]
    ids = [g["id"] for g in guests]

    def some_pairs(most):
        if len(ids) < 2:
            return []
        return [rng.sample(ids, 2) for _ in range(rng.randint(0, most))]

    together, apart = some_pairs(4), some_pairs(4)
    apart = [p for p in apart if p not in together and p[::-1] not in together]
    locks = {g: rng.choice(tables)["id"] for g in rng.sample(ids, min(len(ids), rng.randint(0, 3)))}
    kinds = ["close", "knows", "avoid"]
    relations = [{"a": a, "b": b, "kind": rng.choice(kinds)} for a, b in some_pairs(8)]
    return {
        "guests": guests,
        "tables": tables,
        "together": together,
        "apart": apart,
        "locks": locks,
        "relations": relations,
        "time_limit": 1,
        "seed": rng.randint(0, 3),
    }


def roundtrip(payload):
    return json.loads(json.dumps(handler(json.loads(json.dumps(payload)))))


@pytest.mark.parametrize("seed", range(60))
def test_random_weddings_never_crash_or_break_a_rule(seed):
    payload = wedding(random.Random(seed))
    out = roundtrip(payload)
    assert out["status"] in STATUSES
    if out["status"] in ("optimal", "feasible"):
        event, _, _ = parse(payload)
        assert violations(event, out["assignment"]) == []
        assert set(out["assignment"]) == {g["id"] for g in payload["guests"]}
        if payload["guests"]:
            assert out["score"]["total"] >= out["score"].get("bound", 0)
    elif out["status"] == "infeasible":
        assert out["messages"] and out["assignment"] == {}
    elif out["status"] == "invalid":
        assert out["messages"]


def clash(rng: random.Random) -> dict:
    """Roomy tables, but rules and locks that cannot all hold, plus random noise."""
    payload = wedding(rng)
    payload["tables"] = [
        {"id": f"T{t}", "seats": 8, "wheelchair_spaces": 2, "accessible": True} for t in range(3)
    ]
    payload["guests"] = [
        {"id": f"g{i}", "name": rng.choice(NAMES), "household": f"h{i}"} for i in range(9)
    ]
    a, b, c = rng.sample([f"g{i}" for i in range(9)], 3)
    shape = rng.randrange(3)
    if shape == 0:  # a with b, a apart from c, b and c locked together
        payload.update(together=[[a, b]], apart=[[a, c]], locks={b: "T0", c: "T0"})
    elif shape == 1:  # a chain of "together" across two locked tables
        payload.update(together=[[a, b], [b, c]], apart=[], locks={a: "T0", c: "T1"})
    else:  # a warm-table need with no warm table, plus a lock
        payload["guests"][0]["needs_warm"] = True
        payload.update(together=[], apart=[], locks={"g0": "T1"})
    ids = [g["id"] for g in payload["guests"]]
    kinds = ["close", "knows", "avoid"]
    payload["relations"] = [
        {"a": x, "b": y, "kind": rng.choice(kinds)}
        for x, y in (rng.sample(ids, 2) for _ in range(rng.randint(0, 6)))
    ]
    return payload


@pytest.mark.parametrize("seed", range(30))
def test_every_offered_fix_really_makes_seating_possible(seed):
    payload = clash(random.Random(1000 + seed))
    out = roundtrip(payload)
    assert out["status"] == "infeasible", out["status"]
    assert out["messages"]
    if not out.get("fixes"):
        pytest.skip("explained without a single-change fix")
    event, _, _ = parse(payload)
    for fix in out["fixes"]:
        fixed = relax(event, fix["rule"])
        result = solve(fixed, 2)
        assert result.status in ("optimal", "feasible"), (fix, result.messages)
        assert violations(fixed, result.assignment) == []


def broken(rng: random.Random, payload: dict) -> dict:
    """One random way a payload can be wrong."""
    p = json.loads(json.dumps(payload))
    guests, tables = p["guests"], p["tables"]
    choice = rng.randrange(16)
    if choice == 0:
        p.pop(rng.choice(["guests", "tables"]))
    elif choice == 1 and guests:
        guests.append(dict(guests[0]))  # duplicate id
    elif choice == 2:
        tables.append(dict(tables[0]))  # duplicate table id
    elif choice == 3 and guests:
        guests[0]["wheelchair"] = "yes"
    elif choice == 4:
        tables[0]["seats"] = -1
    elif choice == 5:
        tables[0]["seats"] = 10**9
    elif choice == 6:
        p["together"] = [["g0", "nobody"]]
    elif choice == 7:
        p["locks"] = {"g0": "T99"} if guests else {"nobody": "T0"}
    elif choice == 8:
        p["relations"] = [{"a": "g0", "b": "g0", "kind": "close"}]
    elif choice == 9:
        p["relations"] = [{"a": "g0", "b": "g1", "kind": "married"}]
    elif choice == 10:
        p["time_limit"] = float("nan") if rng.random() < 0.5 else True
    elif choice == 11:
        p["seed"] = rng.choice([-1, 1001, 2.5, "7", None])
    elif choice == 12 and guests:
        guests[0]["id"] = rng.choice(["", 7, None, ["g0"]])
    elif choice == 13:
        p["apart"] = "g0,g1"
    elif choice == 14:
        tables[0] = "T0"
    else:
        p = rng.choice([[], "event", None, 42])
    return p


@pytest.mark.parametrize("seed", range(200))
def test_broken_payloads_are_refused_cleanly(seed):
    rng = random.Random(5000 + seed)
    payload = broken(rng, wedding(rng))
    out = roundtrip(payload)  # must not raise
    assert out["status"] in STATUSES
    if out["status"] == "invalid":
        assert out["messages"] and out["assignment"] == {}
    elif out["status"] in ("optimal", "feasible"):
        event, _, _ = parse(payload)
        assert violations(event, out["assignment"]) == []


def test_a_blank_name_is_shown_by_id_not_as_a_gap():
    payload = {
        "guests": [{"id": "g1", "name": "   "}, {"id": "g2", "name": "Nani"}, {"id": "g3"}],
        "tables": [{"id": "T0", "seats": 8}, {"id": "T1", "seats": 8}],
        "together": [["g1", "g2"]],
        "apart": [["g1", "g3"]],
        "locks": {"g2": "T0", "g3": "T0"},
        "time_limit": 5,
    }
    out = roundtrip(payload)
    assert out["status"] == "infeasible"
    assert "g1 must sit with Nani" in out["messages"][0]


def test_a_clash_the_quick_checks_catch_still_offers_a_checked_fix():
    payload = {
        "guests": [{"id": "dadi", "name": "Dadi", "needs_warm": True}],
        "tables": [{"id": "T0", "seats": 8}],
        "time_limit": 5,
    }
    out = roundtrip(payload)
    assert out["status"] == "infeasible"
    assert out["messages"][0] == "1 guest needs warm ordinary seats; warm tables have 0."
    assert out["fixes"] == [
        {"rule": "need:dadi:warm", "text": "drop the requirement that Dadi needs a warm table"}
    ]
    assert out["messages"][-1] == "Fix: drop the requirement that Dadi needs a warm table."


def test_a_clash_on_a_full_size_wedding_still_offers_checked_fixes():
    from dataclasses import replace

    from seating.fixtures import demo_event

    event = demo_event()
    a, b = event.guests[10].id, event.guests[200].id
    event = replace(
        event,
        together=[*event.together, (a, b)],
        locks={**event.locks, a: event.tables[0].id, b: event.tables[5].id},
    )
    result = solve(event, time_limit=10)
    assert result.status == "infeasible"
    assert result.fixes
    for fix in result.fixes:
        assert solve(relax(event, fix["rule"]), time_limit=10).status in ("optimal", "feasible")


def test_a_clash_that_involves_everyone_falls_back_to_the_whole_event():
    from seating.domain import Event, Guest, Table
    from seating.explain import explain_focused

    # Too few seats: no rule is to blame, so the focused search has nothing to say.
    crowd = Event([Guest(f"g{i}") for i in range(5)], [Table("A", 2), Table("B", 2)])
    assert explain_focused(crowd) is None
    locked = Event(
        [Guest("a"), Guest("b"), Guest("c")],
        [Table("A", 2), Table("B", 2)],
        together=[("a", "b")],
        locks={"a": "A", "b": "B"},
    )
    why = explain_focused(locked)
    assert {c["rule"] for c in why.conflicts} == {"together:a:b", "lock:a", "lock:b"}
    assert len(why.fixes) == 3


def test_the_video_clash_on_the_sample_wedding_gets_fixes_fast():
    """Scene 5 of the demo: Dadi with her sister, apart from a cousin, both locked to T03."""
    import time
    from dataclasses import replace

    from seating.domain import Guest
    from seating.fixtures import demo_event

    event = demo_event()
    plain = [
        g
        for g in event.guests
        if not (g.wheelchair or g.needs_warm or g.needs_draught_free or g.needs_accessible)
        and g.id not in event.locks
        and all(g.id not in pair for pair in [*event.together, *event.apart])
    ]
    sister, cousin = plain[0].id, plain[1].id
    event = replace(
        event,
        guests=[*event.guests, Guest("n1", household="sharma")],
        together=[*event.together, ("n1", sister)],
        apart=[*event.apart, ("n1", cousin)],
        locks={**event.locks, sister: "T03", cousin: "T03"},
    )
    started = time.monotonic()
    result = solve(event, time_limit=10)
    assert time.monotonic() - started < 9
    assert {c["rule"] for c in result.conflicts} == {
        f"together:n1:{sister}",
        f"apart:n1:{cousin}",
        f"lock:{sister}",
        f"lock:{cousin}",
    }
    assert len(result.fixes) == 3
    for fix in result.fixes:
        assert solve(relax(event, fix["rule"]), time_limit=10).status in ("optimal", "feasible")
