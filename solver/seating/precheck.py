"""Cheap necessary conditions, so common failures get a plain-English reason."""

from .domain import Event, eligible


def _guests_need(n: int) -> str:
    return "1 guest needs" if n == 1 else f"{n} guests need"


def precheck(event: Event) -> list[str]:
    name = {g.id: (g.name or "").strip() or g.id for g in event.guests}
    guest = {g.id: g for g in event.guests}
    out = []

    for label, wheel, supply in (
        ("a wheelchair space", True, sum(t.wheelchair_spaces for t in event.tables)),
        ("an ordinary seat", False, sum(t.seats for t in event.tables)),
    ):
        demand = sum(g.wheelchair == wheel for g in event.guests)
        if demand > supply:
            out.append(f"{_guests_need(demand)} {label}; the venue has {supply}.")

    warm = [t for t in event.tables if t.warm]
    for wheel, supply, label in (
        (False, sum(t.seats for t in warm), "ordinary seats"),
        (True, sum(t.wheelchair_spaces for t in warm), "wheelchair spaces"),
    ):
        demand = sum(g.needs_warm and g.wheelchair == wheel for g in event.guests)
        if demand > supply:
            out.append(f"{_guests_need(demand)} warm {label}; warm tables have {supply}.")

    for g in event.guests:
        if not any(eligible(g, t, event.locks) for t in event.tables):
            out.append(f"No table meets the requirements of {name[g.id]}.")

    # Merge companion pairs into groups (union-find).
    parent = {g: g for g in guest}

    def root(g):
        while parent[g] != g:
            g = parent[g]
        return g

    for a, b in event.together:
        parent[root(a)] = root(b)
    groups: dict[str, list[str]] = {}
    for g in guest:
        groups.setdefault(root(g), []).append(g)

    for a, b in event.apart:
        if root(a) == root(b):
            out.append(f"{name[a]} and {name[b]} must sit both together and apart.")

    for members in groups.values():
        if len(members) < 2:
            continue
        wheel = sum(guest[g].wheelchair for g in members)
        fits = any(
            all(eligible(guest[g], t, event.locks) for g in members)
            and wheel <= t.wheelchair_spaces
            and len(members) - wheel <= t.seats
            for t in event.tables
        )
        if not fits:
            who = ", ".join(name[g] for g in members)
            out.append(f"No single table can take this group together: {who}.")
    return out
