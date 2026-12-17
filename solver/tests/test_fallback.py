from ortools.sat.python import cp_model

from seating import model
from seating.check import violations
from seating.domain import Event, Guest, Table


def test_keeps_first_seating_when_optimising_times_out(monkeypatch):
    real = model._solver
    made = []

    class TimedOut(cp_model.CpSolver):
        def solve(self, m, *args):
            return cp_model.UNKNOWN

    def solver(seconds):
        made.append(seconds)
        return TimedOut() if len(made) == 2 else real(seconds)

    monkeypatch.setattr(model, "_solver", solver)
    event = Event([Guest("a", prefers_warm=True)], [Table("T1", seats=1)])
    result = model.solve(event)
    assert len(made) == 2
    assert result.status == "feasible" and result.penalty == 1
    assert violations(event, result.assignment) == []
