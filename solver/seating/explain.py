"""Name the smallest set of rules that clash, and fixes that are proven to work.

Every rule a person set (companions, separations, locks, needs) and every table capacity
gets an on/off switch. CP-SAT reports a set of switches that cannot all be on together;
dropping rules one at a time then shrinks that set until every rule left is needed for the
clash. A fix is only offered after the whole event has been solved with it applied.
`explain_focused` does the same among the guests with rules or needs, for big weddings.
"""

import time
from dataclasses import dataclass, field, replace

from ortools.sat.python import cp_model

from .domain import Event

NEEDS = {
    "warm": ("needs_warm", "needs a warm table"),
    "draught": ("needs_draught_free", "needs a draught-free table"),
    "accessible": ("needs_accessible", "needs an accessible route"),
}
EXPLAIN_SECONDS = 6.0
MAX_FIXES = 3


@dataclass(frozen=True)
class Explanation:
    conflicts: list[dict] = field(default_factory=list)  # {"rule", "text"}
    fixes: list[dict] = field(default_factory=list)  # {"rule", "text"}
    minimal: bool = False  # every listed rule is needed for the clash

    def messages(self) -> list[str]:
        if not self.conflicts:
            return []
        out = [
            "These rules can't all hold together: "
            + "; ".join(c["text"] for c in self.conflicts)
            + "."
        ]
        out += [f"Fix: {f['text']}." for f in self.fixes]
        return out


def rules(event: Event) -> dict[str, str]:
    """Rule id -> plain sentence, for every rule that can take part in a clash."""
    name = {g.id: (g.name or "").strip() or g.id for g in event.guests}
    out = {}
    for a, b in event.together:
        out[f"together:{a}:{b}"] = f"{name[a]} must sit with {name[b]}"
    for a, b in event.apart:
        out[f"apart:{a}:{b}"] = f"{name[a]} and {name[b]} must sit apart"
    for g, t in event.locks.items():
        out[f"lock:{g}"] = f"{name[g]} is locked to {t}"
    for g in event.guests:
        for key, (attr, text) in NEEDS.items():
            if getattr(g, attr):
                out[f"need:{g.id}:{key}"] = f"{name[g.id]} {text}"
    for t in event.tables:
        out[f"seats:{t.id}"] = f"{t.id} has {t.seats} ordinary seat{'s' * (t.seats != 1)}"
        spaces = t.wheelchair_spaces
        out[f"spaces:{t.id}"] = f"{t.id} has {spaces} wheelchair space{'s' * (spaces != 1)}"
    return out


def fix_text(event: Event, rule: str) -> str:
    name = {g.id: (g.name or "").strip() or g.id for g in event.guests}
    kind, *ids = rule.split(":")
    if kind == "together":
        return f"let {name[ids[0]]} and {name[ids[1]]} sit at different tables"
    if kind == "apart":
        return f"allow {name[ids[0]]} and {name[ids[1]]} at the same table"
    if kind == "lock":
        return f"unlock {name[ids[0]]} from {event.locks[ids[0]]}"
    if kind == "need":
        return f"drop the requirement that {name[ids[0]]} {NEEDS[ids[1]][1]}"
    if kind == "seats":
        return f"add one ordinary seat at {ids[0]}"
    return f"add one wheelchair space at {ids[0]}"


def relax(event: Event, rule: str) -> Event:
    """The event with one rule dropped, or one more place at a table."""
    kind, *ids = rule.split(":")
    if kind == "together":
        return replace(event, together=[p for p in event.together if list(p) != ids])
    if kind == "apart":
        return replace(event, apart=[p for p in event.apart if list(p) != ids])
    if kind == "lock":
        return replace(event, locks={g: t for g, t in event.locks.items() if g != ids[0]})
    if kind == "need":
        attr = NEEDS[ids[1]][0]
        guests = [replace(g, **{attr: False}) if g.id == ids[0] else g for g in event.guests]
        return replace(event, guests=guests)
    key = "seats" if kind == "seats" else "wheelchair_spaces"
    tables = [
        replace(t, **{key: getattr(t, key) + 1}) if t.id == ids[0] else t for t in event.tables
    ]
    return replace(event, tables=tables)


def _switched_model(
    event: Event, deadline: float
) -> tuple[cp_model.CpModel, dict[str, cp_model.IntVar]] | None:
    """Every rule enforced only while its switch is on. 'One table per guest' is always on."""
    m = cp_model.CpModel()
    x = {}
    for g in event.guests:
        if time.monotonic() >= deadline:
            return None
        for t in event.tables:
            x[g.id, t.id] = m.new_bool_var(f"x_{g.id}_{t.id}")
    switch = {rule: m.new_bool_var(rule) for rule in rules(event)}
    for g in event.guests:
        if time.monotonic() >= deadline:
            return None
        m.add_exactly_one(x[g.id, t.id] for t in event.tables)
    for t in event.tables:
        if time.monotonic() >= deadline:
            return None
        ordinary = [x[g.id, t.id] for g in event.guests if not g.wheelchair]
        wheel = [x[g.id, t.id] for g in event.guests if g.wheelchair]
        m.add(sum(ordinary) <= t.seats).only_enforce_if(switch[f"seats:{t.id}"])
        m.add(sum(wheel) <= t.wheelchair_spaces).only_enforce_if(switch[f"spaces:{t.id}"])
        for a, b in event.together:
            m.add(x[a, t.id] == x[b, t.id]).only_enforce_if(switch[f"together:{a}:{b}"])
        for a, b in event.apart:
            m.add_bool_or([x[a, t.id].Not(), x[b, t.id].Not()]).only_enforce_if(
                switch[f"apart:{a}:{b}"]
            )
    for g, t in event.locks.items():
        m.add_implication(switch[f"lock:{g}"], x[g, t])
    for g in event.guests:
        if time.monotonic() >= deadline:
            return None
        for key, (attr, _) in NEEDS.items():
            if not getattr(g, attr):
                continue
            for t in event.tables:
                bad = (
                    (key == "warm" and not t.warm)
                    or (key == "draught" and t.draughty)
                    or (key == "accessible" and not t.accessible)
                )
                if bad:
                    m.add_implication(switch[f"need:{g.id}:{key}"], x[g.id, t.id].Not())
    return m, switch


def _check(m, switch, on: list[str], deadline: float) -> tuple[int, list[str]]:
    """Solve with exactly the rules in `on` switched on. Returns (status, core) on failure."""
    if time.monotonic() >= deadline:
        return cp_model.UNKNOWN, []
    enabled = set(on)
    m.clear_assumptions()
    m.add_assumptions([switch[r] for r in on])
    m.add_assumptions([switch[r].Not() for r in switch if r not in enabled])
    solver = cp_model.CpSolver()
    solver.parameters.num_workers = 1  # core extraction needs a single worker
    remaining = deadline - time.monotonic()
    if remaining <= 0:
        return cp_model.UNKNOWN, []
    solver.parameters.max_time_in_seconds = remaining
    status = solver.solve(m)
    core: list[str] = []
    if status == cp_model.INFEASIBLE:
        by_index = {switch[r].index: r for r in on}
        core = [
            by_index[i] for i in solver.sufficient_assumptions_for_infeasibility() if i in by_index
        ]
    return status, core


def explain(event: Event, *, deadline: float | None = None) -> Explanation:
    """Six seconds is a cap within the caller's budget, never an extension."""
    now = time.monotonic()
    deadline = now + EXPLAIN_SECONDS if deadline is None else min(deadline, now + EXPLAIN_SECONDS)
    if now >= deadline:
        return Explanation()
    sentences = rules(event)
    built = _switched_model(event, deadline)
    if built is None:
        return Explanation()
    m, switch = built

    def left():
        return deadline - time.monotonic()

    if left() <= 0:
        return Explanation()
    status, core = _check(m, switch, list(sentences), deadline - left() * 0.6)
    if status != cp_model.INFEASIBLE:
        return Explanation()
    core = core or list(sentences)
    shrink_until = deadline - left() * 0.4  # keep the rest for checking fixes
    minimal = True
    for rule in list(core):  # drop each rule; keep it out if the rest still clash
        if rule not in core:
            continue
        if time.monotonic() >= shrink_until:
            minimal = False
            break
        rest = [r for r in core if r != rule]
        status, smaller = _check(m, switch, rest, min(shrink_until, time.monotonic() + 1.0))
        if status == cp_model.INFEASIBLE:
            smaller_set = set(smaller)
            core = [r for r in rest if r in smaller_set] if smaller else rest
        elif status not in (cp_model.FEASIBLE, cp_model.OPTIMAL):
            minimal = False  # unknown: keep the rule to stay correct

    everything = list(sentences)
    fixes = []
    for rule in core:
        if len(fixes) >= MAX_FIXES or left() <= 0.1:
            break
        if rule.startswith(("seats:", "spaces:")):  # one more place, not no limit at all
            built = _switched_model(relax(event, rule), deadline)
            if built is None:
                break
            m2, switch2 = built
            status, _ = _check(m2, switch2, list(switch2), min(deadline, time.monotonic() + 1.5))
        else:  # same model, that one rule switched off
            status, _ = _check(
                m,
                switch,
                [r for r in everything if r != rule],
                min(deadline, time.monotonic() + 1.5),
            )
        if status in (cp_model.FEASIBLE, cp_model.OPTIMAL):
            fixes.append({"rule": rule, "text": fix_text(event, rule)})
    return Explanation(
        conflicts=[{"rule": r, "text": sentences[r]} for r in core],
        fixes=fixes,
        minimal=minimal,
    )


FOCUSED_MAX_RULES = 8  # a longer list reads as noise, not as a reason


def explain_focused(event: Event, *, deadline: float | None = None) -> Explanation | None:
    """Explain a clash among the guests that have rules or needs, then prove fixes on the
    whole event. Small and fast on big weddings, where the whole-event search runs out of time.

    A clash found among some guests is a clash for the whole event: more guests only take more
    seats. A fix is offered only when a complete seating of the whole event, with that fix
    applied, passes the independent checker. Returns None when the clash needs everyone
    (for example, more guests than seats), so the caller can fall back.
    """
    from .check import violations  # check imports the domain only; keep this module light
    from .greedy import greedy

    now = time.monotonic()
    deadline = now + EXPLAIN_SECONDS if deadline is None else min(deadline, now + EXPLAIN_SECONDS)
    focus = {g for pair in [*event.together, *event.apart] for g in pair} | set(event.locks)
    focus |= {
        g.id
        for g in event.guests
        if g.wheelchair or any(getattr(g, attr) for attr, _ in NEEDS.values())
    }
    if not focus or len(focus) == len(event.guests):
        return None
    sub = replace(
        event,
        guests=[g for g in event.guests if g.id in focus],
        relations=[],
        locks={g: t for g, t in event.locks.items() if g in focus},
    )
    why = explain(sub, deadline=now + (deadline - now) * 0.6)
    if not why.conflicts or len(why.conflicts) > FOCUSED_MAX_RULES:
        return None
    fixes = []
    for conflict in why.conflicts:
        if len(fixes) >= MAX_FIXES or time.monotonic() >= deadline:
            break
        relaxed = relax(event, conflict["rule"])
        for social in (True, False):
            seat = greedy(relaxed, social=social)
            if seat is not None and not violations(relaxed, seat):
                fixes.append({"rule": conflict["rule"], "text": fix_text(event, conflict["rule"])})
                break
    return Explanation(conflicts=why.conflicts, fixes=fixes, minimal=why.minimal)
