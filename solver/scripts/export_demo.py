"""Write the frontend demo scenario from real solver output.

Generate, repair and validate all three outcomes with the real solver.
An optional second output path records timings and validation metrics.

Usage: python scripts/export_demo.py ../frontend/src/demo/scenario.json
"""

import argparse
import json
from dataclasses import asdict, replace
from time import perf_counter

from api.seatmap_core.budget import DEFAULT_TIME_LIMIT
from seating.check import penalty, score, violations
from seating.domain import Event, Guest, Result
from seating.explain import explain
from seating.fixtures import demo_event
from seating.greedy import greedy
from seating.model import solve
from seating.repair import repair

STAY, MOVE_TO = "T03", "T12"  # the tables the replan reveal zooms into

FIRST = [
    "Aarav",
    "Aditi",
    "Akash",
    "Ananya",
    "Arjun",
    "Diya",
    "Ishaan",
    "Kavya",
    "Kiran",
    "Meera",
    "Mihir",
    "Naina",
    "Neha",
    "Nikhil",
    "Priya",
    "Rahul",
    "Riya",
    "Sahil",
    "Sanya",
    "Siddharth",
    "Simran",
    "Tanvi",
    "Varun",
    "Vikram",
    "Zoya",
    "Aditya",
    "Anjali",
    "Dev",
    "Gauri",
    "Harsh",
    "Isha",
    "Jay",
    "Kriti",
    "Manav",
    "Nisha",
    "Om",
    "Pallavi",
    "Rohit",
    "Tara",
    "Yash",
]
SURNAMES = [
    "Agarwal",
    "Bansal",
    "Bhatt",
    "Chopra",
    "Desai",
    "Gupta",
    "Iyer",
    "Jain",
    "Joshi",
    "Kapoor",
    "Khanna",
    "Kulkarni",
    "Malhotra",
    "Menon",
    "Nair",
    "Patel",
    "Rao",
    "Reddy",
    "Saxena",
    "Sethi",
    "Shah",
    "Sinha",
    "Trivedi",
    "Verma",
]


def name_guests(event: Event) -> dict[str, str]:
    names = {}
    for i, g in enumerate(event.guests):
        surname = SURNAMES[int(g.household[1:]) % len(SURNAMES)]
        names[g.id] = f"{FIRST[(i * 7) % len(FIRST)]} {surname}"
    names |= {
        "g008": "Kamla Mehta (Nani)",
        "g009": "Mohan Mehta (Nana)",
        "g012": "Raj Mehta",
        "g016": "Vikram Mehta",
    }
    return names


def free_seats_at(event: Event, seating: dict[str, str], table: str) -> int:
    t = next(t for t in event.tables if t.id == table)
    ordinary = [g for g in event.guests if seating[g.id] == table and not g.wheelchair]
    return t.seats - len(ordinary)


def gather_free_seats(event: Event, seating: dict[str, str], target: str, need: int):
    """Move guests off `target` into other tables' free seats until it has `need` free."""
    seating = dict(seating)
    for g in [g for g in event.guests if seating[g.id] == target]:
        if free_seats_at(event, seating, target) >= need:
            break
        for t in event.tables:
            if t.id == target or free_seats_at(event, seating, t.id) == 0 or g.wheelchair:
                continue
            trial = {**seating, g.id: t.id}
            if not violations(event, trial):
                seating = trial
                break
    assert free_seats_at(event, seating, target) == need, "could not gather free seats"
    return seating


def metrics(event: Event, result: Result, seconds: float) -> dict:
    ids = [g.id for g in event.guests]
    selected = result.selected_guest_ids
    distinct = set(selected)
    if distinct != result.assignment.keys():
        raise ValueError("Selected guest IDs disagree with the exported assignment")
    return {
        "status": result.status,
        "solve_seconds": round(seconds, 3),
        "guests_expected": len(ids),
        "guests_seated": len(distinct.intersection(ids)),
        "selected_assignment_rows": len(selected),
        "hard_rule_violations": len(violations(event, result.assignment)),
        "duplicate_guest_assignments": len(selected) - len(distinct),
        "preference_penalty": penalty(event, result.assignment) if result.assignment else None,
    }


def main(out_path: str, metrics_path: str | None = None, budget: int = DEFAULT_TIME_LIMIT) -> None:
    event = demo_event()
    started = perf_counter()
    result = solve(event, time_limit=budget)
    initial_seconds = perf_counter() - started
    assert result.status in ("optimal", "feasible"), result.messages
    v1 = gather_free_seats(event, result.assignment, MOVE_TO, 4)
    assert not violations(event, v1)

    stay = [g for g in event.guests if v1[g.id] == STAY and not g.wheelchair]
    plain = [
        g
        for g in stay
        if not (g.needs_warm or g.needs_draught_free or g.needs_accessible)
        and all(g.id not in pair for pair in [*event.together, *event.apart])
    ]
    sister = plain[0]
    names = name_guests(event)
    names[sister.id] = "Shanti Sharma"

    sharma = [
        Guest("n1", household="sharma"),
        Guest("n2", household="sharma"),
        Guest("n3", household="sharma"),
        Guest("n4", household="sharma"),
    ]
    names |= {
        "n1": "Savitri Sharma (Dadi)",
        "n2": "Anil Sharma",
        "n3": "Pooja Sharma",
        "n4": "Kabir Sharma",
    }
    late = replace(
        event,
        guests=[*event.guests, *sharma],
        together=[*event.together, ("n1", sister.id)],
        locks={**event.locks, sister.id: STAY},
    )
    started = perf_counter()
    repaired = repair(late, v1, time_limit=budget)
    repair_seconds = perf_counter() - started
    assert repaired.status in ("optimal", "feasible"), repaired.messages
    v2 = repaired.assignment
    moved = [g for g, table in v1.items() if v2.get(g) != table]
    assert len(moved) == repaired.moves == 1
    assert repaired.minimum_moves_proven
    assert v1[moved[0]] == STAY and v2[moved[0]] == MOVE_TO
    names[moved[0]] = "Rohan Verma"

    blocked_event = replace(late, guests=[*late.guests, Guest("n5", wheelchair=True)])
    names["n5"] = "Harish Kapoor"
    started = perf_counter()
    blocked = repair(blocked_event, v2, time_limit=budget)
    blocked_seconds = perf_counter() - started
    assert blocked.status == "infeasible"
    assert not blocked.assignment
    assert "9 guests need a wheelchair space; the venue has 8." in blocked.messages

    expanded = replace(
        blocked_event,
        tables=[
            replace(t, wheelchair_spaces=t.wheelchair_spaces + 1) if t.id == "T01" else t
            for t in blocked_event.tables
        ],
    )
    recovered = repair(expanded, v2, time_limit=budget)
    assert recovered.assignment == {**v2, "n5": "T01"}
    assert not violations(expanded, recovered.assignment)

    # A clash no counting check can see: Dadi must sit with her sister (locked to T03), and
    # must stay apart from a cousin who is also locked to T03.
    cousin = next(g.id for g in plain if v2[g.id] == STAY and g.id not in (sister.id, moved[0]))
    names[cousin] = "Vikram Chopra"
    clash_event = replace(
        late,
        apart=[*late.apart, ("n1", cousin)],
        locks={**late.locks, cousin: STAY},
    )
    why = explain(clash_event)
    expected = {
        f"together:n1:{sister.id}",
        f"lock:{sister.id}",
        f"apart:n1:{cousin}",
        f"lock:{cousin}",
    }
    assert {c["rule"] for c in why.conflicts} == expected and why.minimal, why
    assert why.fixes
    named = replace(
        clash_event, guests=[replace(g, name=names.get(g.id, g.id)) for g in clash_event.guests]
    )
    why = explain(named)

    baseline = metrics(event, replace(result, assignment=v1), initial_seconds)
    preview = metrics(late, repaired, repair_seconds)
    for measurement, expected in ((baseline, 396), (preview, 400)):
        assert measurement["guests_seated"] == measurement["guests_expected"] == expected
        assert measurement["hard_rule_violations"] == 0
        assert measurement["duplicate_guest_assignments"] == 0, measurement
        assert measurement["selected_assignment_rows"] == expected
    simple = greedy(event, social=False)
    report = {
        "budget_seconds_per_solve": budget,
        "generate": baseline,
        "repair": preview
        | {
            "existing_guests_moved": len(moved),
            "minimum_moves_proven": repaired.minimum_moves_proven,
        },
        "blocked": {
            "status": blocked.status,
            "solve_seconds": round(blocked_seconds, 3),
            "messages": blocked.messages,
        },
    }
    if metrics_path:
        with open(metrics_path, "w", encoding="utf-8") as f:
            json.dump(report, f, indent=2)
            f.write("\n")

    scenario = {
        "tables": [asdict(t) for t in event.tables],
        "guests": [{**asdict(g), "name": names[g.id]} for g in blocked_event.guests],
        "late_rsvp": [g.id for g in sharma],
        "blocked_request": "n5",
        "relations": [{"a": a, "b": b, "kind": k} for a, b, k in event.relations],
        "v1": {
            "assignment": v1,
            "penalty": penalty(event, v1),
            "score": score(event, v1),
            "baseline": score(event, simple) if simple else None,
        },
        "v2": {
            "assignment": v2,
            "moves": repaired.moves,
            "minimumMovesProven": repaired.minimum_moves_proven,
            "penalty": penalty(late, v2),
            "reasons": {
                moved[0]: f"Made room at {STAY}: Savitri Sharma must sit with her sister.",
                "n1": f"Must sit with her sister, Shanti Sharma, at {STAY}.",
            },
            "source": "solver",
        },
        "blocked": {"messages": blocked.messages, "source": "solver"},
        "recovery": {"table": recovered.assignment["n5"]},
        "clash": {
            "apart": ["n1", cousin],
            "lock": [cousin, STAY],
            "conflicts": why.conflicts,
            "fixes": why.fixes,
            "messages": why.messages(),
            "source": "solver",
        },
    }
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(scenario, f, indent=1, sort_keys=True)
        f.write("\n")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("scenario")
    parser.add_argument("metrics", nargs="?")
    parser.add_argument("--budget", type=int, default=DEFAULT_TIME_LIMIT)
    args = parser.parse_args()
    main(args.scenario, args.metrics, args.budget)
