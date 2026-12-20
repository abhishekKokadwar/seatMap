"""The reader's quality check grades fairly: perfect answers score 1, wrong ones lose marks."""

import json

from scripts.eval_reader import CASES, expand, fake_api, grade, run_case

CASE = {
    "id": "t",
    "text": "Dadi must sit with Meera.",
    "guests": [{"name": "Dadi", "wheelchair": True}],
    "rules": [["Dadi", "Meera Shah", "together"]],
    "absent": ["Asha"],
    "unsure_mentions": ["Dadi"],
}


def test_a_perfect_answer_scores_one_on_every_case():
    for case in map(expand, json.loads(CASES.read_text(encoding="utf-8"))):
        row = run_case(fake_api(case), "anthropic.claude-haiku-5-5", case)
        assert row["score"] == 1.0, (case["id"], row["marks"])


def test_mistakes_cost_marks():
    found = {
        "guests": [{"name": "Dadi", "household": "", "wheelchair": False}, {"name": "Asha"}],
        "rules": [{"a": "Dadi", "b": "Meera Shah", "kind": "apart"}],
        "knows": [],
        "unsure": [],
    }
    marks = grade(CASE, found)
    assert marks["guests"] < 1 and marks["needs"] < 1
    assert marks["rules"] == 0 and marks["left out"] == 0 and marks["asks"] == 0


def test_names_match_whatever_the_case_or_spacing():
    found = {
        "guests": [{"name": "  dadi ", "wheelchair": True}],
        "rules": [{"a": "meera shah", "b": "DADI", "kind": "together"}],
        "unsure": ["What is Dadi's real name?"],
    }
    assert set(grade(CASE, found).values()) == {1.0}
