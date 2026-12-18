"""Unit tests for the HTTP API, with a fake Step Functions client."""

import base64
import importlib
import json

import pytest

ARN = "arn:aws:states:ap-south-1:123456789012:stateMachine:seating"
BODY = {"event_id": "demo", "guests": [{"id": "a"}], "tables": [{"id": "T1", "seats": 2}]}


class FakeStepFunctions:
    class exceptions:
        class ExecutionDoesNotExist(Exception):
            pass

    def __init__(self):
        self.started = []
        self.runs = {}

    def start_execution(self, **kwargs):
        self.started.append(kwargs)

    def describe_execution(self, executionArn):
        if executionArn not in self.runs:
            raise self.exceptions.ExecutionDoesNotExist
        return self.runs[executionArn]


@pytest.fixture
def api(monkeypatch):
    monkeypatch.setenv("STATE_MACHINE_ARN", ARN)
    monkeypatch.setenv("EVENTS_TABLE", "events")
    monkeypatch.setenv("AWS_DEFAULT_REGION", "ap-south-1")
    app = importlib.import_module("app")
    monkeypatch.setattr(app, "STATE_MACHINE_ARN", ARN)
    monkeypatch.setattr(app, "sfn", FakeStepFunctions())
    return app


def context(user):
    return {"authorizer": {"jwt": {"claims": {"sub": user}}}}


def post(api, body, **extra):
    raw = body if isinstance(body, str) else json.dumps(body)
    reply = api.handler(
        {"routeKey": "POST /seatings", "body": raw, "requestContext": context("asha")} | extra
    )
    return reply["statusCode"], json.loads(reply["body"])


def get(api, run_id, user="asha"):
    reply = api.handler(
        {
            "routeKey": "GET /seatings/{id}",
            "pathParameters": {"id": run_id},
            "requestContext": context(user),
        }
    )
    return reply["statusCode"], json.loads(reply["body"])


def test_start_runs_the_workflow_and_returns_its_id(api):
    status, reply = post(api, BODY)
    [run] = api.sfn.started
    assert (status, reply) == (202, {"id": run["name"]})
    assert run["stateMachineArn"] == ARN
    assert json.loads(run["input"]) == BODY | {"time_limit": 10, "owner": "asha"}


def test_start_accepts_a_base64_body(api):
    encoded = base64.b64encode(json.dumps(BODY).encode()).decode()
    assert post(api, encoded, isBase64Encoded=True)[0] == 202


def test_request_uses_the_same_minimum_as_lambda(api):
    assert post(api, BODY | {"time_limit": 0})[0] == 202
    assert json.loads(api.sfn.started[0]["input"])["time_limit"] == 1


def test_time_limit_is_capped(api):
    post(api, BODY | {"time_limit": 60})
    assert json.loads(api.sfn.started[0]["input"])["time_limit"] == 20


@pytest.mark.parametrize(
    ("body", "status"),
    [
        ("", 400),
        ("{not json", 400),
        ('{"time_limit": NaN}', 400),
        ([], 400),
        ({k: v for k, v in BODY.items() if k != "event_id"}, 400),
        (BODY | {"event_id": "a/b"}, 400),
        (BODY | {"guests": "everyone"}, 400),
        (BODY | {"time_limit": "long"}, 400),
        (BODY | {"time_limit": True}, 400),
        (BODY | {"guests": [{"id": str(i)} for i in range(1001)]}, 413),
        (BODY | {"tables": [{"id": str(i), "seats": 1} for i in range(101)]}, 413),
        (BODY | {"guests": [{"id": "a", "name": "x" * 300_000}]}, 413),
    ],
)
def test_bad_requests_never_start_a_run(api, body, status):
    got, reply = post(api, body)
    assert got == status
    assert reply["error"]
    assert api.sfn.started == []


@pytest.mark.parametrize(
    ("run", "expected"),
    [
        ({"status": "RUNNING"}, {"state": "running"}),
        (
            {"status": "SUCCEEDED", "output": '{"status": "optimal"}'},
            {"state": "done", "result": {"status": "optimal"}},
        ),
        ({"status": "FAILED", "cause": "internal detail"}, {"state": "failed"}),
        ({"status": "TIMED_OUT"}, {"state": "failed"}),
    ],
)
def test_result_reports_the_run_state(api, run, expected):
    run_id = "0" * 32
    api.sfn.runs[f"arn:aws:states:ap-south-1:123456789012:execution:seating:{run_id}"] = run | {
        "input": json.dumps({"owner": "asha"})
    }
    assert get(api, run_id) == (200, expected)


@pytest.mark.parametrize("run_id", ["f" * 32, "not-an-id"])
def test_unknown_result_is_404(api, run_id):
    assert get(api, run_id) == (404, {"error": "seating not found"})


def test_repair_uses_only_the_callers_published_plan(api, monkeypatch):
    context = {"authorizer": {"jwt": {"claims": {"sub": "asha"}}}}
    body = BODY | {"repair": True}

    def published(owner, event_id):
        assert (owner, event_id) == ("asha", "demo")
        return {"publication": {"version": 1, "assignment": {"a": "T1"}}}

    monkeypatch.setattr(api.events, "published", published)
    assert post(api, body, requestContext=context)[0] == 202
    assert json.loads(api.sfn.started[0]["input"])["previous"] == {"a": "T1"}
    assert post(api, body | {"previous": {}})[0] == 400
    monkeypatch.setattr(api.events, "published", lambda *_: {"publication": None})
    assert post(api, body, requestContext=context)[0] == 409


@pytest.mark.parametrize("state", ["RUNNING", "SUCCEEDED"])
def test_only_creator_can_poll(api, state):
    _, started = post(api, BODY | {"owner": "ravi"})
    run_id = started["id"]
    execution = {"status": state, "input": api.sfn.started[0]["input"], "output": "{}"}
    api.sfn.runs[f"arn:aws:states:ap-south-1:123456789012:execution:seating:{run_id}"] = execution
    assert get(api, run_id, "ravi") == (404, {"error": "seating not found"})
    assert get(api, run_id, "asha")[0] == 200


def test_old_run_without_owner_is_private(api):
    run_id = "a" * 32
    api.sfn.runs[f"arn:aws:states:ap-south-1:123456789012:execution:seating:{run_id}"] = {
        "status": "SUCCEEDED",
        "input": json.dumps(BODY),
        "output": "{}",
    }
    assert get(api, run_id) == (404, {"error": "seating not found"})
