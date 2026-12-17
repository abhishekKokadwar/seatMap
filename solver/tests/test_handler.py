"""Integration: JSON event -> handler -> solver -> checker -> JSON response."""

import json
from pathlib import Path

import pytest

from handler import MAX_TIME_LIMIT, handler, parse

EXAMPLE = json.loads((Path(__file__).parent / "data" / "worked_example.json").read_text())


def roundtrip(payload):
    # Lambda delivers JSON and must return JSON-serialisable output.
    return json.loads(json.dumps(handler(json.loads(json.dumps(payload)))))


def test_worked_example():
    out = roundtrip(EXAMPLE)
    assert out["status"] == "optimal"
    assert out["penalty"] == 1
    assert out["assignment"]["rohan"] == "T2"
    assert out["assignment"]["nani"] == out["assignment"]["dada"] == out["assignment"]["meera"]


def test_infeasible_returns_explanation():
    payload = {**EXAMPLE, "tables": [{"id": "T1", "seats": 10}]}
    out = roundtrip(payload)
    assert out["status"] == "infeasible"
    assert out["assignment"] == {}
    assert any("wheelchair" in m for m in out["messages"])


@pytest.mark.parametrize(
    "payload, text",
    [
        ({"tables": []}, "malformed input"),
        ({**EXAMPLE, "guests": [{"id": "a", "vip": True}]}, "unknown guest fields: ['vip']"),
        ({**EXAMPLE, "apart": [["arun"]]}, "pairs"),
        ({**EXAMPLE, "apart": [["arun", "ghost"]]}, "unknown guests"),
        ({**EXAMPLE, "time_limit": None}, "malformed input"),
        ({**EXAMPLE, "time_limit": "soon"}, "could not convert"),
    ],
)
def test_bad_input_is_rejected_not_crashed(payload, text):
    out = roundtrip(payload)
    assert out["status"] == "invalid"
    assert any(text in m for m in out["messages"]), out["messages"]


@pytest.mark.parametrize("given, used", [(10_000, MAX_TIME_LIMIT), (0, 1.0), (-5, 1.0), (15, 15.0)])
def test_time_limit_is_clamped(given, used):
    assert parse({**EXAMPLE, "time_limit": given})[1] == used
