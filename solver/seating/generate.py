"""Realistic synthetic weddings for benchmarks, with fixed seeds.

Guests come in households of 2-6 on the bride's or the groom's side. Friends form clusters
(college, office, neighbours) mostly within one side, with a few links across. About one
guest in twenty has an accessibility or comfort need, and a handful of pairs must or should
stay apart. Tables hold ten, with a little spare room.
"""

import random

from .domain import Event, Guest, Table


def wedding(guests: int, seed: int = 0) -> Event:
    r = random.Random(seed)
    people: list[Guest] = []
    households: list[list[str]] = []
    side_of: dict[str, str] = {}
    wheelchairs = 0
    while len(people) < guests:
        size = min(r.choice((2, 2, 3, 4, 4, 5, 6)), guests - len(people))
        side = r.choice(("bride", "groom"))
        h = f"h{len(households):03}"
        members = []
        for _ in range(size):
            gid = f"g{len(people):04}"
            senior = r.random() < 0.12
            wheel = senior and r.random() < 0.3
            wheelchairs += wheel
            people.append(
                Guest(
                    gid,
                    household=h,
                    wheelchair=wheel,
                    needs_draught_free=senior and r.random() < 0.4,
                    needs_accessible=senior and not wheel and r.random() < 0.2,
                    prefers_warm=r.random() < 0.35,
                )
            )
            members.append(gid)
            side_of[gid] = side
        households.append(members)

    relations: list[tuple[str, str, str]] = []
    for side in ("bride", "groom"):
        pool = [g.id for g in people if side_of[g.id] == side]
        r.shuffle(pool)
        i = 0
        while i < len(pool):  # friend clusters of 5-12 within a side
            cluster = pool[i : i + r.randint(5, 12)]
            i += len(cluster)
            for g in cluster:
                for f in r.sample(cluster, min(len(cluster), r.randint(1, 3))):
                    if f != g:
                        relations.append((g, f, "knows"))
            if len(cluster) >= 2 and r.random() < 0.6:
                a, b = r.sample(cluster, 2)
                relations.append((a, b, "close"))
    ids = [g.id for g in people]
    for _ in range(guests // 40):  # a few friendships across the two families
        a, b = r.sample(ids, 2)
        relations.append((a, b, "knows"))
    for _ in range(max(1, guests // 100)):
        a, b = r.sample(ids, 2)
        relations.append((a, b, "avoid"))
    apart = []
    while len(apart) < max(1, guests // 200):
        a, b = r.sample(ids, 2)
        if side_of[a] != side_of[b] or r.random() < 0.5:
            apart.append((a, b))

    count = -(-int(guests * 1.03) // 10)  # 3% spare room
    spaces_needed = wheelchairs
    tables = []
    for j in range(count):
        space = 1 if spaces_needed > 0 or j < 2 else 0
        spaces_needed -= space
        tables.append(
            Table(
                f"T{j + 1:03}",
                seats=10 - space,
                wheelchair_spaces=space,
                warm=j < count * 0.35,
                draughty=j >= count * 0.9,
            )
        )
    return Event(people, tables, apart=apart, relations=relations)
