"""F2: the smallest set of clashing rules, in plain words, and fixes proven to work."""

import itertools

import pytest

from handler import handler
from seating.check import violations
from seating.domain import Event, Guest, Table
from seating.explain import explain, relax
from seating.model import solve
from seating.repair import repair


def clash() -> Event:
    """Precheck can't see this one: each rule is fine alone, the four together are not."""
    guests = [
        Guest("raj", name="Raj", needs_draught_free=True),
        Guest("vik", name="Vikram"),
        Guest("mee", name="Meera"),
        Guest("x1"),
        Guest("x2"),
    ]
    tables = [Table("T03", 3), Table("T04", 2, draughty=True)]
    return Event(
        guests, tables, together=[("vik", "mee")], apart=[("raj", "vik")], locks={"mee": "T03"}
    )


CLASH_RULES = {"together:vik:mee", "apart:raj:vik", "lock:mee", "need:raj:draught"}


def feasible(event: Event) -> bool:
    return solve(event).status in ("optimal", "feasible")


def test_names_exactly_the_clashing_rules():
    why = explain(clash())
    assert {c["rule"] for c in why.conflicts} == CLASH_RULES
    assert why.minimal
    texts = [c["text"] for c in why.conflicts]
    assert "Meera is locked to T03" in texts and "Raj needs a draught-free table" in texts


def test_every_listed_rule_is_needed():
    event = clash()
    why = explain(event)
    for c in why.conflicts:
        others = [r for r in why.conflicts if r is not c]
        assert others, "a single rule never clashes with nothing"
        assert feasible(relax(event, c["rule"])), c["rule"]


def test_every_fix_really_works():
    event = clash()
    why = explain(event)
    assert why.fixes
    for fix in why.fixes:
        relaxed = relax(event, fix["rule"])
        result = solve(relaxed)
        assert result.status in ("optimal", "feasible")
        assert violations(relaxed, result.assignment) == []


def test_capacity_clash_offers_one_more_place():
    event = Event(
        [Guest("a"), Guest("b"), Guest("c")],
        [Table("T1", 2), Table("T2", 2)],
        together=[("a", "b"), ("b", "c")],
    )
    why = explain(event)
    rules = {c["rule"] for c in why.conflicts}
    assert {"seats:T1", "seats:T2"} <= rules
    assert any(
        f["rule"].startswith("seats:") and "add one ordinary seat" in f["text"] for f in why.fixes
    )


def test_feasible_event_has_nothing_to_explain():
    assert explain(Event([Guest("a")], [Table("T1", 1)])).conflicts == []


def test_solve_and_handler_report_the_conflict():
    result = solve(clash())
    assert result.status == "infeasible"
    assert {c["rule"] for c in result.conflicts} == CLASH_RULES
    assert "can't all hold together" in result.messages[0]
    out = handler(
        {
            "guests": [
                {"id": "raj", "name": "Raj", "needs_draught_free": True},
                {"id": "vik", "name": "Vikram"},
                {"id": "mee", "name": "Meera"},
                {"id": "x1"},
                {"id": "x2"},
            ],
            "tables": [{"id": "T03", "seats": 3}, {"id": "T04", "seats": 2, "draughty": True}],
            "together": [["vik", "mee"]],
            "apart": [["raj", "vik"]],
            "locks": {"mee": "T03"},
        }
    )
    assert out["status"] == "infeasible"
    assert {c["rule"] for c in out["conflicts"]} == CLASH_RULES
    assert out["fixes"]


def test_repair_explains_an_impossible_event():
    event = clash()
    result = repair(event, {"x1": "T03"})
    assert result.status == "infeasible"
    assert {c["rule"] for c in result.conflicts} == CLASH_RULES


@pytest.mark.parametrize("seed", range(40))
def test_random_clashes_are_minimal_and_fixes_hold(seed):
    import random

    r = random.Random(seed)
    guests = [Guest(f"g{i}", needs_warm=r.random() < 0.3) for i in range(5)]
    tables = [Table(f"T{j}", r.randint(1, 3), warm=r.random() < 0.5) for j in range(2)]
    ids = [g.id for g in guests]
    pairs = list(itertools.combinations(ids, 2))
    event = Event(
        guests,
        tables,
        together=r.sample(pairs, r.randint(0, 2)),
        apart=r.sample(pairs, r.randint(0, 3)),
        locks={r.choice(ids): r.choice(tables).id} if r.random() < 0.4 else {},
    )
    if feasible(event):
        return
    why = explain(event)
    assert why.conflicts and why.minimal
    for c in why.conflicts:  # minimal: drop any one listed rule and the rest no longer clash
        assert feasible(_only(event, {x["rule"] for x in why.conflicts} - {c["rule"]}))
    for fix in why.fixes:
        assert feasible(relax(event, fix["rule"]))


def _only(event: Event, keep: set[str]) -> Event:
    """The event with every rule outside `keep` dropped (capacities made unlimited)."""
    from seating.explain import rules

    for rule in rules(event):
        if rule in keep:
            continue
        if rule.startswith(("seats:", "spaces:")):
            for _ in range(len(event.guests)):
                event = relax(event, rule)
        else:
            event = relax(event, rule)
    return event


@pytest.mark.parametrize("mode", ["generate", "repair"])
def test_proven_clash_passes_original_deadline_to_explanation(monkeypatch, mode):
    from seating import model
    from seating.explain import Explanation

    observed, focused = [], []

    def record(event, *, deadline):
        observed.append(deadline)
        return Explanation()

    def nothing_focused(event, *, deadline=None):
        focused.append(deadline)
        return None  # the quick search found nothing, so the whole-event search runs

    monkeypatch.setattr(model, "explain", record)
    monkeypatch.setattr(model, "explain_focused", nothing_focused)
    before = model.time.monotonic()
    result = solve(clash(), 2) if mode == "generate" else repair(clash(), {}, 2)
    after = model.time.monotonic()
    assert result.status == "infeasible" and result.messages == [model.NO_SEATING]
    assert len(observed) == 1 and before + 2 <= observed[0] <= after + 2
    assert focused and all(d is not None and d <= after + 2 for d in focused)


def test_expired_explanation_does_not_build_or_solve(monkeypatch):
    from seating import explain as module

    monkeypatch.setattr(module, "_switched_model", lambda *_: pytest.fail("past deadline"))
    assert not explain(clash(), deadline=0).conflicts


def test_no_minimum_time_extension_during_assumption_setup(monkeypatch):
    from types import SimpleNamespace

    from seating import explain as module

    ticks = iter([0.99, 1.01])
    monkeypatch.setattr(module, "time", SimpleNamespace(monotonic=lambda: next(ticks)))
    monkeypatch.setattr(module.cp_model.CpSolver, "solve", lambda *_: pytest.fail("past deadline"))
    status, _ = module._check(module.cp_model.CpModel(), {}, [], 1.0)
    assert status == module.cp_model.UNKNOWN
