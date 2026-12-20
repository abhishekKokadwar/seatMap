"""The social starting plan seats each family as one unit when a table can take it whole."""

from seating.check import score, violations
from seating.domain import Event, Guest, Table
from seating.generate import wedding
from seating.greedy import greedy


def family(name: str, size: int) -> list[Guest]:
    return [Guest(f"{name}{i}", household=name) for i in range(size)]


def test_families_are_not_scattered_when_tables_fill_up():
    # Listed so that seating one by one would fill table A with the first members of each.
    guests = [
        g for trio in zip(family("s", 3), family("i", 3), family("m", 3), strict=True) for g in trio
    ]
    event = Event(guests, [Table("A", 4), Table("B", 4), Table("C", 4)])
    out = greedy(event)
    assert violations(event, out) == []
    assert score(event, out)["household_splits"] == 0


def test_a_family_bigger_than_any_table_is_split_rather_than_unseated():
    event = Event(family("big", 7), [Table("A", 4), Table("B", 4)])
    out = greedy(event)
    assert out is not None and violations(event, out) == []


def test_keep_apart_inside_a_family_is_respected():
    guests = family("s", 4)
    event = Event(guests, [Table("A", 4), Table("B", 4)], apart=[("s0", "s1")])
    out = greedy(event)
    assert violations(event, out) == [] and out["s0"] != out["s1"]


def test_family_members_locked_to_different_tables_stay_where_locked():
    event = Event(family("s", 3), [Table("A", 4), Table("B", 4)], locks={"s0": "A", "s2": "B"})
    out = greedy(event)
    assert violations(event, out) == [] and (out["s0"], out["s2"]) == ("A", "B")


def test_a_whole_family_that_cannot_fit_anywhere_falls_back_to_its_parts():
    # Only table A is warm; the warm-needing member must go there, the others cannot all fit.
    guests = [Guest("w", household="f", needs_warm=True), *family("f", 4)]
    event = Event(guests, [Table("A", 2, warm=True), Table("B", 4)])
    out = greedy(event)
    assert out is not None and violations(event, out) == []


def test_a_big_wedding_starts_with_few_split_families():
    event = wedding(1000, 0)
    out = greedy(event)
    assert violations(event, out) == []
    assert (
        score(event, out)["household_splits"]
        < score(event, greedy(event, social=False))["household_splits"]
    )
