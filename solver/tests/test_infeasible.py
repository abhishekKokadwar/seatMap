import pytest

from seating.domain import Event, Guest, Table
from seating.model import solve

T = [Table("T1", seats=2), Table("T2", seats=2)]
ABC = [Guest(i, name=i.upper()) for i in "abc"]


@pytest.mark.parametrize(
    "event, text",
    [
        (Event([Guest(str(i)) for i in range(5)], T), "5 guests need an ordinary seat"),
        (Event([Guest("a", wheelchair=True)], T), "wheelchair space; the venue has 0"),
        (Event([Guest("a", needs_warm=True)], T), "warm tables have 0"),
        (Event(ABC, T, together=[("a", "b"), ("b", "c")], apart=[("a", "c")]), "both together"),
        (Event(ABC, T, together=[("a", "b"), ("b", "c")]), "this group together: A, B, C"),
        (Event(ABC, T, together=[("a", "b")], locks={"a": "T1", "b": "T2"}), "group together"),
        # passes every precheck, only the solver can prove it
        (Event(ABC, T, apart=[("a", "b"), ("b", "c"), ("a", "c")]), "A and B must sit apart"),
    ],
)
def test_infeasible_is_explained(event, text):
    result = solve(event)
    assert result.status == "infeasible"
    assert result.assignment == {}
    assert any(text in m for m in result.messages), result.messages


def test_unknown_guest_in_rule_is_rejected():
    with pytest.raises(ValueError, match="unknown guests"):
        solve(Event(ABC, T, apart=[("a", "zzz")]))
