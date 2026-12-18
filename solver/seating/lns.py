"""Large neighbourhood search: re-seat a few related tables at a time, exactly, with CP-SAT.

Freeing every guest at a handful of tables gives a small event of its own. Every preference
that links a freed guest to someone outside those tables is the same wherever the freed guest
sits among them, so the small event's penalty differs from the whole event's by a constant.
An exact improvement of the small event is therefore an exact improvement of the whole.
"""

import random
import time
from dataclasses import replace

from ortools.sat.python import cp_model

from .check import penalty
from .domain import Event


def improve(
    event: Event,
    seating: dict[str, str],
    deadline: float,
    seed: int = 0,
    size: int = 3,
    step: float = 0.05,
) -> dict[str, str]:
    from .model import build_model, hint  # model imports this module

    rng = random.Random(seed)
    tables = [t.id for t in event.tables]
    if len(tables) <= size:
        return seating
    seating = dict(seating)
    guests = {g.id: g for g in event.guests}
    links: dict[str, set[str]] = {g: set() for g in guests}
    for a, b, *_ in [*event.together, *event.relations]:
        links[a].add(b)
        links[b].add(a)
    by_household: dict[str, list[str]] = {}
    for g in event.guests:
        if g.household:
            by_household.setdefault(g.household, []).append(g.id)
    for members in by_household.values():
        for g in members:
            links[g].update(members)

    while time.monotonic() < deadline - 0.05:
        chosen = _neighbourhood(rng, tables, seating, links, size)
        freed = [g for g in guests if seating[g] in chosen]
        if not freed:
            continue
        free = set(freed)
        sub = replace(
            event,
            guests=[guests[g] for g in freed],
            tables=[t for t in event.tables if t.id in chosen],
            together=[p for p in event.together if p[0] in free],
            apart=[p for p in event.apart if p[0] in free and p[1] in free],
            locks={g: t for g, t in event.locks.items() if g in free},
            relations=[r for r in event.relations if r[0] in free and r[1] in free],
        )
        current = {g: seating[g] for g in freed}
        before = penalty(sub, current)
        if before == 0:
            continue
        m, x, terms, aux = build_model(sub)
        hint(m, x, aux, current)
        # Only strictly better seatings are wanted; proving optimality here is wasted time.
        m.add(sum(terms) <= before - 1)
        m.minimize(sum(terms))
        solver = cp_model.CpSolver()
        solver.parameters.num_workers = 1
        solver.parameters.max_time_in_seconds = max(0.01, min(step, deadline - time.monotonic()))
        if solver.solve(m) not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            continue
        found = {g: t for (g, t), var in x.items() if solver.value(var)}
        if len(found) == len(freed) and penalty(sub, found) < before:
            seating.update(found)
    return seating


def _neighbourhood(rng, tables, seating, links, size) -> set[str]:
    """A random table plus the tables where its guests' friends and family sit."""
    start = rng.choice(tables)
    chosen = {start}
    nearby: dict[str, int] = {}
    for g, t in seating.items():
        if t == start:
            for f in links[g]:
                if seating[f] != start:
                    nearby[seating[f]] = nearby.get(seating[f], 0) + 1
    ranked = sorted(nearby, key=lambda t: (-nearby[t], rng.random()))
    for t in ranked:
        if len(chosen) >= size - 1:
            break
        chosen.add(t)
    while len(chosen) < size:  # at least one unrelated table, so guests can spread out
        chosen.add(rng.choice(tables))
    return chosen
