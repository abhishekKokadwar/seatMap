"""One test per hard constraint. Each case is built so dropping the rule changes the answer."""

from seating.check import violations
from seating.domain import Event, Guest, Table
from seating.model import solve

# T1 is warm, T2 is not. prefers_warm pulls a guest to T1, so a hard rule must beat it.
WARM = Table("T1", seats=4, warm=True)
COLD = Table("T2", seats=4, draughty=True, accessible=False)


def ok(event):
    result = solve(event)
    assert result.status == "optimal", result.messages
    assert violations(event, result.assignment) == []
    return result


def test_h1_every_guest_exactly_once():
    r = ok(Event([Guest("a"), Guest("b")], [WARM, COLD]))
    assert sorted(r.assignment) == ["a", "b"]


def test_h2_seat_capacity():
    r = ok(Event([Guest(i, prefers_warm=True) for i in "abc"], [Table("T1", 2, warm=True), COLD]))
    assert list(r.assignment.values()).count("T1") == 2
    assert r.penalty == 1


def test_h3_wheelchair_capacity():
    t1 = Table("T1", seats=4, wheelchair_spaces=1, warm=True)
    t2 = Table("T2", seats=4, wheelchair_spaces=1)
    r = ok(Event([Guest(i, wheelchair=True, prefers_warm=True) for i in "ab"], [t1, t2]))
    assert sorted(r.assignment.values()) == ["T1", "T2"]


def test_h3_ordinary_seats_are_not_wheelchair_spaces():
    r = solve(Event([Guest("a", wheelchair=True)], [WARM]))
    assert r.status == "infeasible"


def only_t1(**need):
    # T1 is full of preference pressure: without the rule, "n" would be pushed to T2.
    t1 = Table("T1", seats=1, warm=True)
    event = Event([Guest("n", **need), Guest("p", prefers_warm=True)], [t1, COLD])
    assert ok(event).assignment["n"] == "T1"


def test_h4_required_warmth():
    only_t1(needs_warm=True)


def test_h5_draught_protection():
    only_t1(needs_draught_free=True)


def test_h6_accessible_route():
    only_t1(needs_accessible=True)


def test_h7_lock():
    r = ok(Event([Guest("a", prefers_warm=True)], [WARM, COLD], locks={"a": "T2"}))
    assert r.assignment == {"a": "T2"}


def test_h8_together():
    guests = [Guest("nani", needs_warm=True), Guest("dada")]
    r = ok(Event(guests, [WARM, COLD], together=[("nani", "dada")]))
    assert r.assignment["nani"] == r.assignment["dada"] == "T1"


def test_h9_apart():
    guests = [Guest("arun", prefers_warm=True), Guest("dev", prefers_warm=True)]
    r = ok(Event(guests, [WARM, COLD], apart=[("arun", "dev")]))
    assert r.assignment["arun"] != r.assignment["dev"]


def test_s2_household_stays_together():
    r = ok(Event([Guest(i, household="h") for i in "abcd"], [WARM, COLD]))
    assert len(set(r.assignment.values())) == 1 and r.penalty == 0


def test_worked_example():
    """Two tables of 4 places, T1 = 3 seats + 1 wheelchair space. Rohan cannot also fit on T1."""
    event = Event(
        [
            Guest("nani", needs_warm=True),
            Guest("dada"),
            Guest("arun"),
            Guest("dev"),
            Guest("meera", wheelchair=True),
            Guest("rohan", prefers_warm=True),
        ],
        [Table("T1", 3, wheelchair_spaces=1, warm=True), Table("T2", 4)],
        together=[("nani", "dada")],
        apart=[("arun", "dev")],
    )
    r = ok(event)
    assert r.assignment["meera"] == r.assignment["nani"] == r.assignment["dada"] == "T1"
    assert r.assignment["rohan"] == "T2"
    assert r.penalty == 1
