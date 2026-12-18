from scripts.benchmark import markdown, run
from seating.check import violations
from seating.generate import wedding
from seating.model import solve
from seating.precheck import precheck


def test_generated_wedding_is_valid_and_repeatable():
    a, b = wedding(120, seed=3), wedding(120, seed=3)
    assert a == b
    assert len(a.guests) == 120 and a.relations and not precheck(a)


def test_generated_wedding_can_be_seated():
    event = wedding(80, seed=1)
    result = solve(event, time_limit=5)
    assert result.status in ("optimal", "feasible")
    assert violations(event, result.assignment) == []


def test_benchmark_reports_both_planners():
    results = run([60], budget=2, seed=0)
    assert results[0]["seatmap"]["hard_rule_violations"] == 0
    assert "Simple planner" in markdown(results)
