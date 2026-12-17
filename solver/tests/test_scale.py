import random

from seating.check import penalty, violations
from seating.domain import Event, Guest, Table
from seating.fixtures import demo_event
from seating.model import solve


def test_demo_fixture_396_guests():
    event = demo_event()
    result = solve(event, time_limit=20)
    assert result.status in ("optimal", "feasible"), result.messages
    assert len(result.assignment) == 396
    assert violations(event, result.assignment) == []


def test_random_events_agree_with_checker():
    for seed in range(20):
        rng = random.Random(seed)
        guests = [
            Guest(
                str(i),
                household=str(i // 3),
                wheelchair=rng.random() < 0.1,
                needs_warm=rng.random() < 0.2,
                needs_draught_free=rng.random() < 0.1,
                prefers_warm=rng.random() < 0.4,
            )
            for i in range(20)
        ]
        tables = [
            Table(str(i), seats=6, wheelchair_spaces=1, warm=i < 2, draughty=i == 4)
            for i in range(5)
        ]
        event = Event(guests, tables, together=[("0", "1")], apart=[("2", "3")])
        result = solve(event)
        if result.status != "infeasible":
            assert violations(event, result.assignment) == [], f"seed {seed}"
            assert result.penalty == penalty(event, result.assignment)
