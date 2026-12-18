"""CP-SAT table assignment. Constraint IDs H1-H9 / S1-S2 match WEDDING-SEATING-PLAN.md."""

import time

from ortools.sat.python import cp_model

from api.seatmap_core.budget import DEFAULT_TIME_LIMIT

from .check import penalty
from .domain import Event, Result, eligible, validate
from .precheck import precheck

NO_SEATING = (
    "No seating satisfies all required rules together. Review separation, companion and lock rules."
)
TIMED_OUT = "No seating found in the time limit. Run again."


def _solver(seconds: float) -> cp_model.CpSolver:
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = seconds
    solver.parameters.num_workers = 8
    return solver


def read_assignment(solver, variables) -> tuple[dict[str, str], tuple[str, ...]]:
    """Reject repeated guests before converting selected seats to a dictionary."""
    rows = [(g, t) for (g, t), var in variables.items() if solver.value(var)]
    ids = tuple(g for g, _ in rows)
    if len(ids) != len(set(ids)):
        raise RuntimeError("Solver selected multiple tables for the same guest")
    return dict(rows), ids


def solve(event: Event, time_limit: float = DEFAULT_TIME_LIMIT) -> Result:
    """Find any valid seating first, then spend the remaining time on preferences.

    A large event can yield no solution at all if optimised from the start, so the
    first valid seating is kept as the fallback.
    """
    deadline = time.monotonic() + time_limit
    validate(event)
    if problems := precheck(event):
        return Result("infeasible", messages=problems)

    if time.monotonic() >= deadline:
        return Result("unknown", messages=[TIMED_OUT])
    m, x, penalties = build_model(event)
    remaining = deadline - time.monotonic()
    if remaining <= 0:
        return Result("unknown", messages=[TIMED_OUT])
    first = _solver(remaining)
    status = first.solve(m)  # no objective yet: feasibility only
    if status == cp_model.INFEASIBLE:
        return Result("infeasible", messages=[NO_SEATING])
    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return Result("unknown", messages=[TIMED_OUT])
    fallback, ids = read_assignment(first, x)

    incumbent = Result(
        "feasible", assignment=fallback, penalty=penalty(event, fallback), selected_guest_ids=ids
    )
    if time.monotonic() >= deadline:
        return incumbent
    for (g, t), var in x.items():
        m.add_hint(var, fallback[g] == t)
    m.minimize(sum(penalties))
    remaining = deadline - time.monotonic()
    if remaining <= 0:
        return incumbent
    best = _solver(remaining)
    status = best.solve(m)
    if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        found, ids = read_assignment(best, x)
        score = penalty(event, found)
        if score <= incumbent.penalty:
            return Result(
                "optimal" if status == cp_model.OPTIMAL else "feasible",
                assignment=found,
                penalty=score,
                selected_guest_ids=ids,
            )
    return incumbent


def build_model(event: Event):
    m = cp_model.CpModel()
    x = {
        (g.id, t.id): m.new_bool_var(f"x_{g.id}_{t.id}")
        for g in event.guests
        for t in event.tables
        if eligible(g, t, event.locks)
    }

    def at(g, t):  # 0 when the pair is ineligible
        return x.get((g, t), 0)

    for g in event.guests:  # H1
        m.add_exactly_one(x[g.id, t.id] for t in event.tables if (g.id, t.id) in x)
    for t in event.tables:  # H2, H3
        m.add(sum(at(g.id, t.id) for g in event.guests if not g.wheelchair) <= t.seats)
        m.add(sum(at(g.id, t.id) for g in event.guests if g.wheelchair) <= t.wheelchair_spaces)
    for t in event.tables:
        for a, b in event.together:  # H8
            m.add(at(a, t.id) == at(b, t.id))
        for a, b in event.apart:  # H9
            m.add(at(a, t.id) + at(b, t.id) <= 1)

    penalties = [  # S1: one point per missed warmth preference
        x[g.id, t.id]
        for g in event.guests
        for t in event.tables
        if g.prefers_warm and not t.warm and (g.id, t.id) in x
    ]
    households: dict[str, list[str]] = {}
    for g in event.guests:
        if g.household:
            households.setdefault(g.household, []).append(g.id)
    for name, members in households.items():  # S2: one point per extra table used
        if len(members) < 2:
            continue
        used = []
        for t in event.tables:
            if not any((g, t.id) in x for g in members):
                continue
            u = m.new_bool_var(f"h_{name}_{t.id}")
            for g in members:
                if (g, t.id) in x:
                    m.add_implication(x[g, t.id], u)
            used.append(u)
        penalties.append(sum(used) - 1)
    return m, x, penalties
