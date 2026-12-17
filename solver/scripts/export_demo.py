"""Write the frontend demo scenario from real solver output.

v1 and the blocked replan come from the solver. v2 is hand-made until RSVP repair
lands (Day 3), but it is validated with the same checker as solver output.

Usage: python scripts/export_demo.py ../frontend/src/demo/scenario.json
"""

import json
import sys
from dataclasses import asdict, replace

from seating.check import penalty, violations
from seating.domain import Event, Guest
from seating.fixtures import demo_event
from seating.model import solve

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


def main(out_path: str) -> None:
    event = demo_event()
    result = solve(event, time_limit=30)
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
    sister, mover = plain[0], plain[1]
    names = name_guests(event)
    names[sister.id] = "Shanti Sharma"
    names[mover.id] = "Rohan Verma"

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
    )
    # Hand-made repair: Dadi must sit with her sister at the full T03, so one guest moves.
    v2 = {**v1, "n1": STAY, mover.id: MOVE_TO, "n2": MOVE_TO, "n3": MOVE_TO, "n4": MOVE_TO}
    assert not violations(late, v2), violations(late, v2)

    blocked_event = replace(late, guests=[*late.guests, Guest("n5", wheelchair=True)])
    names["n5"] = "Harish Kapoor"
    blocked = solve(blocked_event, time_limit=10)
    assert blocked.status == "infeasible"

    scenario = {
        "tables": [asdict(t) for t in event.tables],
        "guests": [{**asdict(g), "name": names[g.id]} for g in blocked_event.guests],
        "late_rsvp": [g.id for g in sharma],
        "blocked_request": "n5",
        "v1": {"assignment": v1, "penalty": penalty(event, v1)},
        "v2": {
            "assignment": v2,
            "penalty": penalty(late, v2),
            "reasons": {
                mover.id: f"Made room at {STAY}: Savitri Sharma must sit with her sister.",
                "n1": f"Must sit with her sister, Shanti Sharma, at {STAY}.",
            },
            "source": "hand-made, validated by the checker",
        },
        "blocked": {"messages": blocked.messages, "source": "solver"},
    }
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(scenario, f, indent=1, sort_keys=True)
        f.write("\n")
    print(f"v1 penalty {scenario['v1']['penalty']}, v2 penalty {scenario['v2']['penalty']}")
    print("blocked:", blocked.messages)


if __name__ == "__main__":
    main(sys.argv[1])
