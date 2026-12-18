"""Independent validator. Deliberately shares no logic with the CP-SAT model."""

from .domain import Event


def violations(event: Event, assignment: dict[str, str]) -> list[str]:
    out = []
    tables = {t.id: t for t in event.tables}
    ids = {g.id for g in event.guests}
    out += [f"H1 {g}: not seated" for g in ids - assignment.keys()]
    out += [f"H1 {g}: unknown guest" for g in assignment.keys() - ids]

    for g in event.guests:
        if g.id not in assignment:
            continue
        t = tables.get(assignment[g.id])
        if t is None:
            out.append(f"H1 {g.id}: unknown table")
            continue
        if g.needs_warm and not t.warm:
            out.append(f"H4 {g.id}: needs warm")
        if g.needs_draught_free and t.draughty:
            out.append(f"H5 {g.id}: needs draught free")
        if g.needs_accessible and not t.accessible:
            out.append(f"H6 {g.id}: needs accessible route")

    for t in tables.values():
        here = [g for g in event.guests if assignment.get(g.id) == t.id]
        wheel = sum(g.wheelchair for g in here)
        if len(here) - wheel > t.seats:
            out.append(f"H2 {t.id}: over seat capacity")
        if wheel > t.wheelchair_spaces:
            out.append(f"H3 {t.id}: over wheelchair capacity")

    out += [f"H7 {g}: moved off lock" for g, t in event.locks.items() if assignment.get(g) != t]
    out += [
        f"H8 {a},{b}: split" for a, b in event.together if assignment.get(a) != assignment.get(b)
    ]
    out += [f"H9 {a},{b}: share" for a, b in event.apart if assignment.get(a) == assignment.get(b)]
    return out


def penalty(event: Event, assignment: dict[str, str]) -> int:
    """Soft-constraint points for a complete assignment."""
    warm = {t.id for t in event.tables if t.warm}
    points = sum(g.prefers_warm and assignment[g.id] not in warm for g in event.guests)  # S1
    households: dict[str, set[str]] = {}
    for g in event.guests:
        if g.household:
            households.setdefault(g.household, set()).add(assignment[g.id])
    return points + sum(len(tables) - 1 for tables in households.values())  # S2
