from seating.check import violations
from seating.domain import Event, Guest, Table
from seating.repair import repair


def test_keep_returning_guest_even_when_moving_would_improve_both_preferences():
    event = Event(
        [
            Guest("a", household="h", prefers_warm=True),
            Guest("new", household="h", needs_warm=True),
        ],
        [Table("cold", 1), Table("warm", 2, warm=True)],
    )
    result = repair(event, {"a": "cold", "departed": "warm"})
    assert result.moves == 0 and result.minimum_moves_proven
    # Missed warmth, a split household, and both members alone: still cheaper than one move.
    assert result.penalty == 1 + 4 + 2 * 10
    assert result.assignment == {"a": "cold", "new": "warm"}


def test_one_move_with_a_locked_companion():
    event = Event(
        [Guest(g) for g in ("sister", "returning", "new")],
        [Table("T03", 2), Table("T12", 2)],
        together=[("sister", "new")],
        locks={"sister": "T03"},
    )
    previous = {"sister": "T03", "returning": "T03"}
    result = repair(event, previous)
    assert result.moves == 1 and result.minimum_moves_proven
    assert result.assignment == {"sister": "T03", "new": "T03", "returning": "T12"}
    assert not violations(event, result.assignment)
    assert previous["returning"] == "T03"


def test_moves_due_to_removed_table_and_new_lock():
    event = Event([Guest("a"), Guest("b")], [Table("x", 2), Table("y", 1)], locks={"a": "y"})
    result = repair(event, {"a": "x", "b": "removed"})
    assert result.moves == 2 and result.minimum_moves_proven
    assert result.assignment == {"a": "y", "b": "x"}


def test_impossible_repair_and_timeout_have_no_assignment():
    event = Event([Guest("a", wheelchair=True)], [Table("x", 1)])
    result = repair(event, {"a": "x"})
    assert result.status == "infeasible" and "wheelchair" in result.messages[0]
    assert not result.assignment and result.moves is None
    result = repair(Event([Guest("a")], [Table("x", 1)]), {"a": "x"}, 0)
    assert result.status == "unknown" and not result.minimum_moves_proven


def test_timed_incumbent_does_not_claim_unproved_minimum(monkeypatch):
    from ortools.sat.python import cp_model

    from seating import repair as module

    class Interrupted(cp_model.CpSolver):
        def solve(self, model):
            # Simulate a time limit with a valid incumbent but no proof.
            status = super().solve(model)
            if status == cp_model.INFEASIBLE:
                return status
            assert status == cp_model.OPTIMAL
            return cp_model.FEASIBLE

    monkeypatch.setattr(module, "_solver", lambda seconds: Interrupted())
    event = Event([Guest("a"), Guest("b")], [Table("x", 2)], locks={"a": "x"})
    result = repair(event, {"a": "old", "b": "old"})
    assert result.status == "feasible"
    assert result.moves == 2 and not result.minimum_moves_proven
    assert not violations(event, result.assignment)
