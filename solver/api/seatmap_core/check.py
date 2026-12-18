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


def _acquaintances(event: Event) -> dict[str, set[str]]:
    """Everyone each guest knows: household, required companions, close and knows relations."""
    known: dict[str, set[str]] = {g.id: set() for g in event.guests}
    by_household: dict[str, list[str]] = {}
    for g in event.guests:
        if g.household:
            by_household.setdefault(g.household, []).append(g.id)
    links = [(a, b) for members in by_household.values() for a in members for b in members]
    links += list(event.together)
    links += [(a, b) for a, b, kind in event.relations if kind != "avoid"]
    for a, b in links:
        if a != b:
            known[a].add(b)
            known[b].add(a)
    return known


def score(event: Event, assignment: dict[str, str]) -> dict[str, int]:
    """Missed preferences, counted one by one, plus their weighted total."""
    seat = assignment
    warm = {t.id for t in event.tables if t.warm}
    households: dict[str, set[str]] = {}
    for g in event.guests:
        if g.household:
            households.setdefault(g.household, set()).add(seat[g.id])
    alone = sum(
        bool(friends) and all(seat[f] != seat[g] for f in friends)
        for g, friends in _acquaintances(event).items()
    )
    # A pair listed twice counts once.
    pairs = {kind: set() for kind in ("close", "knows", "avoid")}
    for a, b, kind in event.relations:
        pairs[kind].add(frozenset((a, b)))
    together = {
        kind: sum(seat[a] == seat[b] for a, b in map(tuple, found)) for kind, found in pairs.items()
    }
    counts = {
        "warm_missed": sum(g.prefers_warm and seat[g.id] not in warm for g in event.guests),  # S1
        "household_splits": sum(len(tables) - 1 for tables in households.values()),  # S2
        "alone": alone,  # S3
        "avoid_shared": together["avoid"],  # S4
        "close_apart": len(pairs["close"]) - together["close"],  # S5
        "knows_apart": len(pairs["knows"]) - together["knows"],  # S6
    }
    w = event.weights
    counts["total"] = (
        w.warm * counts["warm_missed"]
        + w.household * counts["household_splits"]
        + w.alone * counts["alone"]
        + w.avoid * counts["avoid_shared"]
        + w.close * counts["close_apart"]
        + w.knows * counts["knows_apart"]
    )
    return counts


def penalty(event: Event, assignment: dict[str, str]) -> int:
    """Weighted soft-constraint points for a complete assignment."""
    return score(event, assignment)["total"]
