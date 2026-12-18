"""Oracle test: on small events, compare the solver with every possible seating."""

import itertools
import random

import pytest

from seating.check import penalty, violations
from seating.domain import Event, Guest, Table, Weights
from seating.model import solve


def random_event(seed: int) -> Event:
    r = random.Random(seed)
    guests = [
        Guest(
            f"g{i}",
            household=f"h{r.randint(0, 2)}" if r.random() < 0.6 else "",
            wheelchair=r.random() < 0.15,
            needs_warm=r.random() < 0.2,
            needs_draught_free=r.random() < 0.15,
            needs_accessible=r.random() < 0.15,
            prefers_warm=r.random() < 0.4,
        )
        for i in range(r.randint(3, 7))
    ]
    tables = [
        Table(
            f"T{j}",
            seats=r.randint(1, 4),
            wheelchair_spaces=r.randint(0, 1),
            warm=r.random() < 0.5,
            draughty=r.random() < 0.3,
            accessible=r.random() < 0.8,
        )
        for j in range(r.randint(2, 3))
    ]
    ids = [g.id for g in guests]
    return Event(
        guests,
        tables,
        together=[tuple(r.sample(ids, 2)) for _ in range(r.randint(0, 1))],
        apart=[tuple(r.sample(ids, 2)) for _ in range(r.randint(0, 2))],
        locks={r.choice(ids): r.choice(tables).id} if r.random() < 0.2 else {},
        relations=[
            (*r.sample(ids, 2), r.choice(("close", "knows", "avoid")))
            for _ in range(r.randint(0, 3))
        ],
        weights=Weights(*(r.randint(0, 6) for _ in range(6))) if r.random() < 0.5 else Weights(),
    )


def best_penalty(event: Event) -> int | None:
    """Lowest penalty over every valid seating, or None if there is none."""
    ids = [g.id for g in event.guests]
    scores = [
        penalty(event, a)
        for combo in itertools.product([t.id for t in event.tables], repeat=len(ids))
        if not violations(event, a := dict(zip(ids, combo, strict=True)))
    ]
    return min(scores, default=None)


@pytest.mark.parametrize("seed", range(300))
def test_solver_matches_exhaustive_search(seed):
    event = random_event(seed)
    expected = best_penalty(event)
    result = solve(event, time_limit=5)
    if expected is None:
        assert result.status == "infeasible"
        assert result.messages
    else:
        assert result.status == "optimal"
        assert violations(event, result.assignment) == []
        assert result.penalty == expected
        assert result.bound == expected  # optimal, so the proven bound is tight


@pytest.mark.parametrize("seed", range(100))
def test_repair_matches_exhaustive_search(seed):
    from seating.repair import repair

    event = random_event(seed)
    ids = [g.id for g in event.guests]
    tables = [t.id for t in event.tables]
    previous = {g: tables[i % len(tables)] for i, g in enumerate(ids[:-1])}
    scores = []
    for combo in itertools.product(tables, repeat=len(ids)):
        assignment = dict(zip(ids, combo, strict=True))
        if not violations(event, assignment):
            moves = sum(assignment[g] != t for g, t in previous.items())
            scores.append((moves, penalty(event, assignment)))
    result = repair(event, previous)
    if scores:
        assert (result.moves, result.penalty) == min(scores)
        assert result.minimum_moves_proven
        assert not violations(event, result.assignment)
    else:
        assert result.status == "infeasible"
