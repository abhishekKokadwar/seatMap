"""Greedy start and large neighbourhood search: always valid, never worse."""

import random
import time

import pytest

from seating import model
from seating.check import penalty, violations
from seating.domain import Event, Guest, Table
from seating.greedy import greedy
from seating.lns import improve


def social_event(seed: int, guests: int = 60, tables: int = 8) -> Event:
    r = random.Random(seed)
    people = [
        Guest(
            f"g{i}",
            household=f"h{i // 3}" if r.random() < 0.7 else "",
            wheelchair=r.random() < 0.05,
            needs_warm=r.random() < 0.05,
            prefers_warm=r.random() < 0.4,
        )
        for i in range(guests)
    ]
    rooms = [
        Table(f"T{j}", seats=9, wheelchair_spaces=1, warm=j < tables // 3, draughty=j == tables - 1)
        for j in range(tables)
    ]
    ids = [g.id for g in people]
    relations = [
        (*r.sample(ids, 2), r.choice(("close", "knows", "knows", "avoid"))) for _ in range(80)
    ]
    return Event(
        people,
        rooms,
        together=[("g0", "g1")],
        apart=[("g2", "g5")],
        locks={"g7": "T3"},
        relations=relations,
    )


@pytest.mark.parametrize("seed", range(10))
@pytest.mark.parametrize("social", [True, False])
def test_greedy_is_valid_or_gives_up(seed, social):
    event = social_event(seed)
    seating = greedy(event, social=social)
    if seating is not None:
        assert violations(event, seating) == []


def test_greedy_gives_up_when_it_cannot_place_a_group():
    event = Event([Guest("a"), Guest("b")], [Table("T1", 1), Table("T2", 1)], together=[("a", "b")])
    assert greedy(event) is None


@pytest.mark.parametrize("seed", range(5))
def test_lns_never_breaks_rules_or_gets_worse(seed):
    event = social_event(seed)
    start = greedy(event)
    assert start is not None
    better = improve(event, start, time.monotonic() + 1, seed=seed)
    assert violations(event, better) == []
    assert penalty(event, better) <= penalty(event, start)


def test_lns_improves_a_poor_start():
    event, start = next(
        (e, s) for e in map(social_event, range(50)) if (s := greedy(e, social=False))
    )
    better = improve(event, start, time.monotonic() + 2)
    assert penalty(event, better) < penalty(event, start)


def test_large_event_path_returns_a_checked_seating(monkeypatch):
    monkeypatch.setattr(model, "LARGE", 0)
    event = social_event(1)
    result = model.solve(event, time_limit=4)
    assert result.status in ("optimal", "feasible")
    assert violations(event, result.assignment) == []
    assert result.penalty == penalty(event, result.assignment)
    assert result.bound is None or result.bound <= result.penalty


@pytest.mark.parametrize("seed", [0, 1, 2, 3])
def test_every_seed_returns_a_valid_seating(seed):
    from seating.generate import wedding

    event = wedding(120, seed=5)
    result = model.solve(event, time_limit=3, seed=seed)
    assert result.status in ("feasible", "optimal")
    assert violations(event, result.assignment) == []


@pytest.mark.parametrize("seed", [-1, 1001, 1.5, "2", True])
def test_handler_rejects_bad_seeds(seed):
    from handler import handler

    reply = handler({"guests": [], "tables": [], "seed": seed})
    assert reply["status"] == "invalid" and "seed" in reply["messages"][0]
