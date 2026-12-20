"""Fast one-pass seating: a warm start for CP-SAT, and the baseline SeatMap is compared with.

`social=True` seats each group where the people they know already sit.
`social=False` is what a careful person with a spreadsheet does: guests with needs first,
then households in list order, each at the first table with room.
Neither backtracks, so either may fail on a tight event and return None.
"""

from collections import deque
from itertools import chain

from .domain import Event, eligible


def greedy(event: Event, social: bool = True) -> dict[str, str] | None:
    guests = {g.id: g for g in event.guests}
    tables = {t.id: t for t in event.tables}
    seats = {t.id: t.seats for t in event.tables}
    spaces = {t.id: t.wheelchair_spaces for t in event.tables}
    seated: dict[str, list[str]] = {t.id: [] for t in event.tables}
    out: dict[str, str] = {}

    # Required companions are placed as one group.
    parent = {g: g for g in guests}

    def root(g):
        while parent[g] != g:
            parent[g] = parent[parent[g]]
            g = parent[g]
        return g

    for a, b in event.together:
        parent[root(a)] = root(b)
    parts: dict[str, list[str]] = {}  # groups the rules require
    for g in guests:
        parts.setdefault(root(g), []).append(g)

    apart: dict[str, set[str]] = {g: set() for g in guests}
    for a, b in event.apart:
        apart[a].add(b)
        apart[b].add(a)

    by_household: dict[str, list[str]] = {}
    for g in event.guests:
        if g.household:
            by_household.setdefault(g.household, []).append(g.id)

    if social:
        # Seat a family as one unit when one table can take it whole; placing members one
        # by one scatters families once tables fill, and search rarely has time to undo that.
        largest = max((t.seats + t.wheelchair_spaces for t in event.tables), default=0)
        for members in by_household.values():
            roots = {root(g) for g in members}
            block = list(chain.from_iterable(parts[r] for r in roots))
            locked = {event.locks[g] for g in block if g in event.locks}
            if (
                len(roots) > 1
                and len(block) <= largest
                and len(locked) <= 1
                and not any(apart[g].intersection(block) for g in block)
            ):
                first = root(members[0])
                for r in roots:
                    parent[root(r)] = first
    units: dict[str, list[list[str]]] = {}  # each unit, as the required groups it joins
    for r, part in parts.items():
        units.setdefault(root(r), []).append(part)
    groups = {r: list(chain.from_iterable(us)) for r, us in units.items()}

    w = event.weights
    like: dict[str, dict[str, int]] = {g: {} for g in guests}

    def add(a, b, points):
        like[a][b] = like[a].get(b, 0) + points
        like[b][a] = like[b].get(a, 0) + points

    for members in by_household.values():
        for i, a in enumerate(members):
            for b in members[i + 1 :]:
                add(a, b, w.household + w.alone)
    for a, b, kind in event.relations:
        if a != b:
            add(a, b, {"close": w.close + w.alone, "knows": w.knows + w.alone}.get(kind, -w.avoid))

    def fits(group, t):
        wheel = sum(guests[g].wheelchair for g in group)
        return (
            all(eligible(guests[g], tables[t], event.locks) for g in group)
            and wheel <= spaces[t]
            and len(group) - wheel <= seats[t]
            and not any(apart[g].intersection(seated[t]) for g in group)
        )

    def gain(group, t):
        points = sum(like[g].get(s, 0) for g in group for s in seated[t])
        return points - w.warm * sum(guests[g].prefers_warm and not tables[t].warm for g in group)

    order = list(groups.values())
    if social:
        # Hardest groups first, then walk the friendship graph so friends arrive together.
        hard = [grp for grp in order if _constrained(grp, guests, event)]
        rest = [grp for grp in order if not _constrained(grp, guests, event)]
        hard.sort(key=lambda grp: sum(fits(grp, t) for t in tables))
        order = hard + _friend_order(rest, like, root)
    else:
        # A careful person seats guests with needs first, then everyone in list order.
        order.sort(key=lambda grp: not _constrained(grp, guests, event))
    pending = deque(order)
    while pending:
        group = pending.popleft()
        options = [t for t in tables if fits(group, t)]
        if not options:
            split = units.get(root(group[0]), [])
            if social and len(split) > 1:  # the family won't fit whole: seat its groups apart
                units[root(group[0])] = []
                pending.extendleft(reversed(split))
                continue
            return None
        if social:
            best = max(options, key=lambda t: (gain(group, t), seats[t] + spaces[t]))
        else:
            best = options[0]
        for g in group:
            out[g] = best
            seated[best].append(g)
            if guests[g].wheelchair:
                spaces[best] -= 1
            else:
                seats[best] -= 1
    return out


def _constrained(group, guests, event) -> bool:
    return any(
        g in event.locks
        or guests[g].wheelchair
        or guests[g].needs_warm
        or guests[g].needs_draught_free
        or guests[g].needs_accessible
        for g in group
    )


def _friend_order(groups, like, root):
    """Breadth-first over who-likes-whom, strongest ties first."""
    by_root = {root(grp[0]): grp for grp in groups}
    done: set[str] = set()
    out = []
    for start in sorted(by_root, key=lambda r: -len(by_root[r])):
        if start in done:
            continue
        queue = deque([start])
        done.add(start)
        while queue:
            grp = by_root[queue.popleft()]
            out.append(grp)
            friends = sorted(
                {(points, root(f)) for g in grp for f, points in like[g].items() if points > 0},
                reverse=True,
            )
            for _, r in friends:
                if r in by_root and r not in done:
                    done.add(r)
                    queue.append(r)
    return out
