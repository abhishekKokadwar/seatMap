from types import SimpleNamespace

import pytest
from ortools.sat.python import cp_model

from seating import model
from seating.check import violations
from seating.domain import Event, Guest, Table


def timed_out_after(count, made, real):
    class TimedOut(cp_model.CpSolver):
        def solve(self, m, *args):
            return cp_model.UNKNOWN

    def solver(seconds):
        made.append(seconds)
        return TimedOut() if len(made) == count else real(seconds)

    return solver


def test_keeps_greedy_seating_when_optimising_times_out(monkeypatch):
    made = []
    monkeypatch.setattr(model, "_solver", timed_out_after(1, made, model._solver))
    event = Event([Guest("a", prefers_warm=True)], [Table("T1", seats=1)])
    result = model.solve(event)
    assert len(made) == 1
    assert result.status == "feasible" and result.penalty == 1
    assert violations(event, result.assignment) == []


def test_keeps_first_seating_when_greedy_fails_and_optimising_times_out(monkeypatch):
    made = []
    monkeypatch.setattr(model, "_solver", timed_out_after(2, made, model._solver))
    monkeypatch.setattr(model, "greedy", lambda event, social=True: None)
    event = Event([Guest("a", prefers_warm=True)], [Table("T1", seats=1)])
    result = model.solve(event)
    assert len(made) == 2
    assert result.status == "feasible" and result.penalty == 1
    assert violations(event, result.assignment) == []


def test_invalid_greedy_seating_is_discarded(monkeypatch):
    monkeypatch.setattr(model, "greedy", lambda event, social=True: {"a": "T1", "b": "T1"})
    event = Event([Guest("a"), Guest("b")], [Table("T1", 2), Table("T2", 2)], apart=[("a", "b")])
    result = model.solve(event)
    assert result.status == "optimal" and violations(event, result.assignment) == []


@pytest.mark.parametrize(
    ("elapsed", "budgets", "expected"),
    [
        ([0, 10], [], "unknown"),  # precheck consumed the budget
        ([0, 1, 10], [], "feasible"),  # keep the greedy seating
        ([0, 1, 3, 10], [], "feasible"),  # no time left after adding hints
        ([0, 1, 3, 9.75], [0.25], "optimal"),
    ],
)
def test_generation_uses_one_deadline(monkeypatch, elapsed, budgets, expected):
    clock = iter(elapsed)
    monkeypatch.setattr(model, "time", SimpleNamespace(monotonic=lambda: next(clock)))
    calls = []
    real = model._solver

    def record(seconds):
        calls.append(seconds)
        return real(seconds)

    monkeypatch.setattr(model, "_solver", record)
    event = Event([Guest("a", prefers_warm=True)], [Table("T1", seats=1)])
    result = model.solve(event, time_limit=10)
    assert calls == budgets
    assert result.status == expected
    if expected == "unknown":
        assert not result.assignment and result.messages == [model.TIMED_OUT]
    else:
        assert result.assignment == {"a": "T1"} and result.penalty == 1


def test_repair_never_starts_search_after_model_build_exhausts_budget(monkeypatch):
    from seating import repair

    clock = iter([0, 0, 0, 11, 11])
    monkeypatch.setattr(repair, "time", SimpleNamespace(monotonic=lambda: next(clock)))
    monkeypatch.setattr(repair, "_solver", lambda _: pytest.fail("deadline already expired"))
    event = Event([Guest("a")], [Table("T1", seats=1)])
    result = repair.repair(event, {"a": "T1"}, time_limit=10)
    assert result.status == "unknown" and not result.assignment
