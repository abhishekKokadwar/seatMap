"""CP-SAT table assignment. Constraint IDs H1-H9 / S1-S2 match WEDDING-SEATING-PLAN.md."""

import math
import time
from dataclasses import replace

from ortools.sat.python import cp_model

from api.seatmap_core.budget import DEFAULT_TIME_LIMIT

from .check import penalty, violations
from .domain import Event, Result, eligible, validate
from .explain import explain, explain_focused
from .greedy import greedy
from .lns import improve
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


def infeasible(event: Event, deadline: float) -> Result:
    """A proven-impossible event, with the clashing rules named when they can be found.

    The focused search (guests with rules or needs) answers in well under a second on a big
    wedding; the whole-event search is the fallback when the clash needs everyone.
    """
    focused = explain_focused(event, deadline=deadline)
    why = focused if focused is not None and focused.fixes else explain(event, deadline=deadline)
    if not why.conflicts and focused is not None:
        why = focused
    return Result(
        "infeasible",
        messages=why.messages() or [NO_SEATING],
        conflicts=why.conflicts,
        fixes=why.fixes,
    )


def _with_fixes(event: Event, problems: list[str], deadline: float) -> Result:
    """A clash the quick checks caught. On events small enough to explain in time, also find
    the rules involved and fixes the solver has checked, so the planner can fix it in one click."""
    if deadline - time.monotonic() < 0.5:
        return Result("infeasible", messages=problems)
    why = explain_focused(event, deadline=deadline)
    if why is None:
        if len(event.guests) * len(event.tables) > LARGE:
            return Result("infeasible", messages=problems)
        why = explain(event, deadline=deadline)
    return Result(
        "infeasible",
        messages=problems + [f"Fix: {f['text']}." for f in why.fixes],
        conflicts=why.conflicts,
        fixes=why.fixes,
    )


# Above this many guest-table pairs, one CP-SAT model improves slowly: seat greedily, improve
# with large neighbourhood search, and keep the last part of the budget for a proven bound.
LARGE = 3000
HUGE = 40000  # guest-table pairs; above this, skip the whole-event model
LNS_SHARE = 0.7


def solve(event: Event, time_limit: float = DEFAULT_TIME_LIMIT, seed: int = 0) -> Result:
    """Find a valid seating fast, then spend the remaining time on preferences.

    Every candidate is a complete valid seating, so the best one so far is always returned
    when time runs out. Different seeds search differently, so parallel runs complement
    each other.
    """
    started = time.monotonic()
    deadline = started + time_limit
    validate(event)
    if problems := precheck(event):
        return _with_fixes(event, problems, deadline)

    if time.monotonic() >= deadline:
        return Result("unknown", messages=[TIMED_OUT])
    # Two cheap starts; keep the better one that passes the independent check.
    starts = [s for s in (greedy(event), greedy(event, social=False)) if s is not None]
    starts = [s for s in starts if not violations(event, s)]
    start = min(starts, key=lambda s: penalty(event, s), default=None)
    if start is None:
        # The quick starts failed: maybe a clash among the guests with rules. Proving that on
        # those guests alone takes well under a second, and proves it for the whole wedding.
        half = time.monotonic() + (deadline - time.monotonic()) * 0.5
        why = explain_focused(event, deadline=half) if half - time.monotonic() >= 0.25 else None
        if why is not None and why.conflicts:
            return Result(
                "infeasible",
                messages=why.messages() or [NO_SEATING],
                conflicts=why.conflicts,
                fixes=why.fixes,
            )
    pairs = sum(eligible(g, t, event.locks) for g in event.guests for t in event.tables)
    if start is not None and pairs > HUGE:
        # Building one model this size alone takes many seconds: search the whole budget.
        start = improve(event, start, deadline, seed=seed)
        return Result(
            "feasible",
            assignment=start,
            penalty=penalty(event, start),
            selected_guest_ids=tuple(start),
        )
    m, x, penalties, aux = build_model(event)
    large = len(x) > LARGE
    if start is None:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            return Result("unknown", messages=[TIMED_OUT])
        first = _solver(remaining)
        first.parameters.random_seed = seed
        status = first.solve(m)  # no objective yet: feasibility only
        if status == cp_model.INFEASIBLE:
            return infeasible(event, deadline)
        if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            return Result("unknown", messages=[TIMED_OUT])
        start, _ = read_assignment(first, x)
    if large:
        lns_end = started + time_limit * LNS_SHARE
        start = improve(event, start, lns_end, seed=seed)

    incumbent = Result(
        "feasible",
        assignment=start,
        penalty=penalty(event, start),
        selected_guest_ids=tuple(start),
    )
    if time.monotonic() >= deadline:
        return incumbent
    hint(m, x, aux, start)
    m.minimize(sum(penalties))
    remaining = deadline - time.monotonic()
    if remaining <= 0:
        return incumbent
    best = _solver(remaining)
    best.parameters.random_seed = seed
    if large:  # symmetry and probing cost seconds of presolve on big events
        best.parameters.symmetry_level = 0
        best.parameters.cp_model_probing_level = 0
    status = best.solve(m)
    if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        # Proven lower bound on the penalty of any seating (tolerate float noise).
        bound = max(0, math.ceil(best.best_objective_bound - 1e-6))
        found, ids = read_assignment(best, x)
        score = penalty(event, found)
        if score <= incumbent.penalty:
            return Result(
                "optimal" if status == cp_model.OPTIMAL else "feasible",
                assignment=found,
                penalty=score,
                selected_guest_ids=ids,
                bound=min(bound, score),
            )
        return replace(incumbent, bound=min(bound, incumbent.penalty))
    return incumbent


def hint(m: cp_model.CpModel, x, aux, assignment: dict[str, str]) -> None:
    """Hint every variable, so CP-SAT starts from this seating instead of repairing it."""
    m.clear_hints()
    for (g, t), var in x.items():
        m.add_hint(var, assignment[g] == t)
    for var, value in aux:
        m.add_hint(var, value(assignment))


def build_model(event: Event):
    """Returns the model, x[guest, table], penalty terms and (aux variable, value-of) pairs."""
    m = cp_model.CpModel()
    aux = []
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

    w = event.weights
    penalties = [  # S1: missed warmth preference
        w.warm * x[g.id, t.id]
        for g in event.guests
        for t in event.tables
        if g.prefers_warm and not t.warm and (g.id, t.id) in x
    ]
    households: dict[str, list[str]] = {}
    for g in event.guests:
        if g.household:
            households.setdefault(g.household, []).append(g.id)
    for name, members in households.items():  # S2: each extra table a household uses
        if len(members) < 2:
            continue
        used = []
        for t in event.tables:
            if not any((g, t.id) in x for g in members):
                continue
            u = m.new_bool_var(f"h_{name}_{t.id}")
            aux.append((u, lambda s, ms=members, t=t.id: any(s[g] == t for g in ms)))
            for g in members:
                if (g, t.id) in x:
                    m.add_implication(x[g, t.id], u)
            used.append(u)
        penalties.append(w.household * (sum(used) - 1))

    # S3-S6 use one indicator per guest or pair, never one per pair and table:
    # "a sits at t without b" is x[a,t] - x[b,t], so a single bound per table suffices.
    def tables_of(g):
        return [t.id for t in event.tables if (g, t.id) in x]

    if w.alone:  # S3: nobody they know at their table
        for g, friends in _known(event).items():
            if not friends:
                continue
            alone = m.new_bool_var(f"alone_{g}")
            aux.append((alone, lambda s, g=g, fs=friends: all(s[f] != s[g] for f in fs)))
            for t in tables_of(g):
                m.add(alone >= x[g, t] - sum(at(f, t) for f in friends))
            penalties.append(w.alone * alone)

    for kind, weight in (("close", w.close), ("knows", w.knows)):  # S5, S6: pair sits apart
        for a, b in _pairs(event, kind) if weight else ():
            apart = m.new_bool_var(f"{kind}_{a}_{b}")
            aux.append((apart, lambda s, a=a, b=b: s[a] != s[b]))
            for t in tables_of(a):
                m.add(apart >= x[a, t] - at(b, t))
            penalties.append(weight * apart)

    for a, b in _pairs(event, "avoid") if w.avoid else ():  # S4: pair shares a table
        shared = m.new_bool_var(f"avoid_{a}_{b}")
        aux.append((shared, lambda s, a=a, b=b: s[a] == s[b]))
        for t in tables_of(a):
            if (b, t) in x:
                m.add(shared >= x[a, t] + x[b, t] - 1)
        penalties.append(w.avoid * shared)
    return m, x, penalties, aux


def _known(event: Event) -> dict[str, set[str]]:
    """Guest -> people they know: household, companions, close and knows relations."""
    known = {g.id: set() for g in event.guests}
    household: dict[str, set[str]] = {}
    for g in event.guests:
        if g.household:
            household.setdefault(g.household, set()).add(g.id)
    for g in event.guests:
        if g.household:
            known[g.id] |= household[g.household] - {g.id}
    for a, b, *kind in [*event.together, *event.relations]:
        if kind != ["avoid"] and a != b:
            known[a].add(b)
            known[b].add(a)
    return known


def _pairs(event: Event, kind: str) -> list[tuple[str, str]]:
    """Distinct pairs of one relation kind, in a stable order."""
    return sorted({tuple(sorted((a, b))) for a, b, k in event.relations if k == kind})


def worst_penalty(event: Event) -> int:
    """An upper bound on any seating's preference penalty."""
    w, n = event.weights, len(event.guests)
    pairs = {k: len(_pairs(event, k)) for k in ("close", "knows", "avoid")}
    return (
        (w.warm + w.household + w.alone) * n
        + w.avoid * pairs["avoid"]
        + w.close * pairs["close"]
        + w.knows * pairs["knows"]
    )
