from dataclasses import replace

import pytest
from ortools.sat.python import cp_model

from scripts.export_demo import metrics
from seating.domain import Event, Guest, Table
from seating.model import read_assignment, solve
from seating.repair import repair


def test_repeated_guest_cannot_be_hidden_by_dictionary_conversion():
    model = cp_model.CpModel()
    variables = {("a", t): model.new_bool_var(t) for t in ("T1", "T2")}
    for var in variables.values():
        model.add(var == 1)
    solver = cp_model.CpSolver()
    assert solver.solve(model) == cp_model.OPTIMAL
    with pytest.raises(RuntimeError, match="multiple tables"):
        read_assignment(solver, variables)


def test_metrics_count_selected_rows_independently_of_the_assignment_map():
    event = Event([Guest("a", name="Maya"), Guest("b", name="Maya")], [Table("T1", 2)])
    first = solve(event)
    for result in (first, repair(event, first.assignment)):
        report = metrics(event, result, 0)
        assert report["selected_assignment_rows"] == report["guests_seated"] == 2
        assert report["duplicate_guest_assignments"] == 0
        repeated = replace(result, selected_guest_ids=("a", "a", "b"))
        assert metrics(event, repeated, 0)["duplicate_guest_assignments"] == 1
        with pytest.raises(ValueError, match="disagree"):
            metrics(event, replace(result, selected_guest_ids=("a", "a")), 0)
