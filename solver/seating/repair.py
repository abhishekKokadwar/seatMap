"""Repair a published roster, prioritising returning guests over preferences."""

import time
from dataclasses import replace

from ortools.sat.python import cp_model

from api.seatmap_core.budget import DEFAULT_TIME_LIMIT

from .check import penalty, violations
from .domain import Event, Result, validate
from .model import (
    LARGE,
    NO_SEATING,
    TIMED_OUT,
    _solver,
    build_model,
    infeasible,
    read_assignment,
    worst_penalty,
)
from .precheck import precheck


def repair(
    event: Event, previous: dict[str, str], time_limit: float = DEFAULT_TIME_LIMIT
) -> Result:
    deadline = time.monotonic() + time_limit
    validate(event)
    if not isinstance(previous, dict) or not all(
        isinstance(g, str) and g.strip() and isinstance(t, str) and t.strip()
        for g, t in previous.items()
    ):
        raise ValueError("previous must map guest IDs to table IDs")
    if problems := precheck(event):
        return Result("infeasible", messages=problems)

    returning = {g.id: previous[g.id] for g in event.guests if g.id in previous}
    # A conflicting lock forces a move. Never override it with the temporary pins.
    conflict = any(event.locks.get(g, t) != t for g, t in returning.items())
    zero_excluded = conflict
    if not conflict:
        fixed = replace(event, locks=returning | event.locks)
        result = _search(fixed, returning, min(deadline, time.monotonic() + time_limit * 0.2))
        if result.moves == 0:
            return result
        zero_excluded = result.status == "infeasible"

    # With zero ruled out, a one-move solution certifies the movement minimum.
    if zero_excluded and returning:
        result = _search(event, returning, min(deadline, time.monotonic() + time_limit * 0.35), 1)
        if result.moves == 1:
            return replace(result, minimum_moves_proven=True)

    result = _search(event, returning, deadline)
    if result.status == "infeasible":  # no moves cap or pins here: the event itself is impossible
        return infeasible(event, deadline)
    if zero_excluded and result.moves == 1:
        return replace(result, minimum_moves_proven=True)
    return result


def _search(
    event: Event, returning: dict[str, str], deadline: float, cap: int | None = None
) -> Result:
    timeout = Result("unknown", messages=[TIMED_OUT])
    if time.monotonic() >= deadline:
        return timeout
    model, x, preferences, _ = build_model(event)
    moves = sum(1 - x.get((g, t), 0) for g, t in returning.items())
    if cap is not None:
        model.add(moves <= cap)
    for g, t in returning.items():
        if (g, t) in x:
            model.add_hint(x[g, t], 1)
    # One move outweighs every preference combined.
    model.minimize((worst_penalty(event) + 1) * moves + sum(preferences))
    remaining = deadline - time.monotonic()
    if remaining <= 0:
        return timeout
    solver = _solver(remaining)
    if len(x) > LARGE:  # symmetry and probing cost seconds of presolve on big events
        solver.parameters.symmetry_level = 0
        solver.parameters.cp_model_probing_level = 0
    status = solver.solve(model)
    if status == cp_model.INFEASIBLE:
        return Result("infeasible", messages=[NO_SEATING])
    if status not in (cp_model.FEASIBLE, cp_model.OPTIMAL):
        return timeout
    assignment, ids = read_assignment(solver, x)
    if broken := violations(event, assignment):
        raise RuntimeError(f"Invalid repair: {broken[:5]}")
    count = sum(assignment[g] != t for g, t in returning.items())
    optimal = status == cp_model.OPTIMAL
    return Result(
        "optimal" if optimal else "feasible",
        assignment,
        penalty(event, assignment),
        moves=count,
        selected_guest_ids=ids,
        minimum_moves_proven=optimal or count == 0,
    )
