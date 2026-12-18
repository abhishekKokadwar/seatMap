"""Demo fixture: 396 guests, 40 tables of 10 places (8 of them wheelchair), 4 ordinary free."""

import random

from .domain import Event, Guest, Table


def demo_event() -> Event:
    tables = [
        Table(
            f"T{i:02}",
            seats=9 if i <= 8 else 10,
            wheelchair_spaces=1 if i <= 8 else 0,
            warm=i <= 15,
            draughty=i > 34,
        )
        for i in range(1, 41)
    ]
    guests = [
        Guest(
            f"g{i:03}",
            household=f"h{i // 4:02}",
            wheelchair=i < 8,
            needs_draught_free=i in (8, 9),  # grandparents
            prefers_warm=i % 2 == 0,  # 198 want one of about 150 warm places
        )
        for i in range(396)
    ]
    return Event(guests, tables, apart=[("g012", "g016")], relations=friends(guests))  # uncles


def friends(guests: list[Guest]) -> list[tuple[str, str, str]]:
    """College, office and neighbourhood groups of 6-10 that cut across households."""
    r = random.Random(7)
    ids = [g.id for g in guests]
    r.shuffle(ids)
    out = []
    i = 0
    while i < len(ids):
        group = ids[i : i + r.randint(6, 10)]
        i += len(group)
        for g in group:
            for f in r.sample(group, min(len(group), 2)):
                if f != g:
                    out.append((g, f, "knows"))
        if len(group) > 1:
            out.append((group[0], group[1], "close"))
    return out
