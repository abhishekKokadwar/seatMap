"""Demo fixture: 396 guests, 40 tables of 10 places (8 of them wheelchair), 4 ordinary free."""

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
    return Event(guests, tables, apart=[("g012", "g016")])  # the two uncles
