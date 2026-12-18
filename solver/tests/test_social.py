"""S3-S6: nobody alone, avoid pairs, close and knows pairs, priorities and the proven bound."""

import pytest

from api.seatmap_core.input import parse_event
from handler import handler
from seating.check import score, violations
from seating.domain import Event, Guest, Table, Weights
from seating.model import solve


def ok(event):
    result = solve(event)
    assert result.status == "optimal", result.messages
    assert violations(event, result.assignment) == []
    assert result.bound == result.penalty
    return result


def test_s3_nobody_sits_alone_even_against_warmth():
    # Both prefer warmth, but the warm table has one seat: friends share the cold table.
    event = Event(
        [Guest("a", prefers_warm=True), Guest("b", prefers_warm=True)],
        [Table("W", 1, warm=True), Table("C", 2)],
        relations=[("a", "b", "knows")],
    )
    r = ok(event)
    assert r.assignment == {"a": "C", "b": "C"}
    assert score(event, r.assignment)["alone"] == 0


def test_s3_household_members_count_as_known():
    event = Event(
        [Guest("a", household="h"), Guest("b", household="h"), Guest("c", prefers_warm=True)],
        [Table("W", 2, warm=True), Table("C", 2)],
    )
    r = ok(event)
    assert r.assignment["a"] == r.assignment["b"]


def test_s3_guests_with_no_acquaintances_are_never_alone():
    event = Event([Guest("a"), Guest("b")], [Table("T1", 1), Table("T2", 1)])
    assert ok(event).penalty == 0


def test_s4_avoid_is_soft_unlike_apart():
    one_table = [Table("T", 2)]
    soft = Event([Guest("a"), Guest("b")], one_table, relations=[("a", "b", "avoid")])
    r = ok(soft)
    assert score(soft, r.assignment)["avoid_shared"] == 1 and r.penalty == Weights().avoid
    hard = Event([Guest("a"), Guest("b")], one_table, apart=[("a", "b")])
    assert solve(hard).status == "infeasible"


def test_s4_avoid_pair_separated_when_there_is_room():
    event = Event(
        [Guest("a"), Guest("b")], [Table("T1", 2), Table("T2", 2)], relations=[("a", "b", "avoid")]
    )
    r = ok(event)
    assert r.assignment["a"] != r.assignment["b"]


def test_s5_close_beats_knows():
    # Room for one pair at T1: the close pair takes it over the knows pair.
    event = Event(
        [Guest(g) for g in "abcd"],
        [Table("T1", 2), Table("T2", 1), Table("T3", 1)],
        relations=[("a", "b", "close"), ("c", "d", "knows")],
        weights=Weights(alone=0),
    )
    r = ok(event)
    assert r.assignment["a"] == r.assignment["b"] == "T1"
    assert score(event, r.assignment)["knows_apart"] == 1


def test_zero_weight_turns_a_preference_off():
    event = Event(
        [Guest("a"), Guest("b")],
        [Table("T1", 1), Table("T2", 1)],
        relations=[("a", "b", "close")],
        weights=Weights(close=0, alone=0),
    )
    assert ok(event).penalty == 0


def test_score_counts_each_pair_once():
    event = Event(
        [Guest("a"), Guest("b")],
        [Table("T1", 1), Table("T2", 1)],
        relations=[("a", "b", "close"), ("b", "a", "close")],
    )
    counts = score(event, {"a": "T1", "b": "T2"})
    assert counts["close_apart"] == 1 and counts["alone"] == 2
    assert counts["total"] == 2 * 10 + 3


def test_parse_relations_and_weights():
    event = parse_event(
        {
            "guests": [{"id": "a"}, {"id": "b"}],
            "tables": [{"id": "T", "seats": 2}],
            "relations": [{"a": "a", "b": "b", "kind": "close"}],
            "weights": {"alone": 20},
        }
    )
    assert event.relations == [("a", "b", "close")]
    assert event.weights == Weights(alone=20)


@pytest.mark.parametrize(
    "extra, text",
    [
        ({"relations": [{"a": "a", "b": "b", "kind": "loves"}]}, "kind"),
        ({"relations": [{"a": "a", "b": "zed", "kind": "knows"}]}, "unknown guests"),
        ({"relations": [{"a": "a", "b": "a", "kind": "knows"}]}, "themselves"),
        ({"relations": [{"a": "a", "b": "b"}]}, "a, b and kind"),
        ({"relations": {}}, "must be a list"),
        ({"weights": {"vip": 3}}, "unknown weights"),
        ({"weights": {"alone": -1}}, "weights.alone"),
        ({"weights": {"alone": True}}, "weights.alone"),
    ],
)
def test_invalid_social_input(extra, text):
    payload = {"guests": [{"id": "a"}, {"id": "b"}], "tables": [{"id": "T", "seats": 2}], **extra}
    out = handler(payload)
    assert out["status"] == "invalid"
    assert text in out["messages"][0]


def test_handler_reports_score_and_proven_gap():
    payload = {
        "guests": [{"id": "a", "prefers_warm": True}, {"id": "b", "prefers_warm": True}],
        "tables": [{"id": "W", "seats": 1, "warm": True}, {"id": "C", "seats": 2}],
        "relations": [{"a": "a", "b": "b", "kind": "close"}],
    }
    out = handler(payload)
    assert out["status"] == "optimal"
    assert out["score"]["total"] == out["penalty"] == 2
    assert out["score"]["bound"] == 2 and out["score"]["proven_gap"] == 0
    assert out["score"]["warm_missed"] == 2 and out["score"]["alone"] == 0


def test_handler_reports_the_simple_planner_for_comparison():
    payload = {
        "guests": [{"id": g, "household": "h" if g in "ab" else ""} for g in "abcd"],
        "tables": [{"id": "T1", "seats": 3}, {"id": "T2", "seats": 3}],
        "relations": [{"a": "c", "b": "d", "kind": "close"}, {"a": "a", "b": "c", "kind": "avoid"}],
    }
    out = handler(payload)
    assert out["baseline"]["total"] >= out["score"]["total"]
    assert set(out["baseline"]) == set(out["score"]) - {"bound", "proven_gap"}
