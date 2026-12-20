"""End-to-end tests for the deployed workflow and HTTP API.

They call real AWS, so they only run when SEATMAP_STACK names a deployed stack:
    SEATMAP_STACK=seatmap pytest tests/test_workflow_aws.py
"""

import json
import os
import secrets
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

import boto3
import pytest
from boto3.dynamodb.conditions import Key

STACK = os.environ.get("SEATMAP_STACK")
REGION = os.environ.get("AWS_REGION", "ap-south-1")
EXAMPLE = Path(__file__).parent / "data" / "worked_example.json"

pytestmark = pytest.mark.skipif(not STACK, reason="set SEATMAP_STACK to test a deployed stack")


@pytest.fixture(scope="module")
def outputs():
    stacks = boto3.client("cloudformation", REGION).describe_stacks(StackName=STACK)["Stacks"]
    return {o["OutputKey"]: o["OutputValue"] for o in stacks[0]["Outputs"]}


@pytest.fixture
def payload():
    """The worked example under a throwaway event id, so tests never touch real plans."""
    return json.loads(EXAMPLE.read_text()) | {"event_id": f"test-{uuid.uuid4()}"}


@pytest.fixture
def saved_plans(outputs, payload):
    table = boto3.resource("dynamodb", REGION).Table(outputs["PlansTableName"])

    def query():
        return table.query(
            KeyConditionExpression=Key("event_id").eq(payload["event_id"]), ConsistentRead=True
        )["Items"]

    yield query
    for item in query():
        table.delete_item(Key={"event_id": item["event_id"], "plan_id": item["plan_id"]})


def run(outputs, payload):
    sfn = boto3.client("stepfunctions", REGION)
    arn = sfn.start_execution(
        stateMachineArn=outputs["SeatingWorkflowArn"], input=json.dumps(payload)
    )["executionArn"]
    deadline = time.monotonic() + 120
    while time.monotonic() < deadline:
        execution = sfn.describe_execution(executionArn=arn)
        if execution["status"] != "RUNNING":
            assert execution["status"] == "SUCCEEDED", execution.get("cause")
            return json.loads(execution["output"])
        time.sleep(1)
    pytest.fail("workflow still running after 120 s")


def test_possible_seating_is_saved(outputs, payload, saved_plans):
    out = run(outputs, payload)
    assert (out["status"], out["penalty"], out["assignment"]["rohan"]) == ("optimal", 1, "T2")

    [plan] = saved_plans()
    assert plan["plan_id"] == out["plan_id"]
    assert plan["penalty"] == 1
    assert json.loads(plan["assignment"]) == out["assignment"]


def test_impossible_seating_is_explained_and_not_saved(outputs, payload, saved_plans):
    payload["guests"].append({"id": "harish", "name": "Harish", "wheelchair": True})

    out = run(outputs, payload)

    assert out["status"] == "infeasible"
    assert out["messages"][0] == "2 guests need a wheelchair space; the venue has 1."
    # Small events also get fixes the solver has checked, passed through to the app.
    assert all(m.startswith("Fix: ") for m in out["messages"][1:])
    assert out["fixes"] and all(f["rule"].startswith("spaces:") for f in out["fixes"])
    assert saved_plans() == []


@pytest.mark.parametrize(
    "error, retries_so_far, status, wait",
    [
        ("Lambda.TooManyRequestsException", 0, "RETRIABLE", 2),
        ("Lambda.ServiceException", 2, "RETRIABLE", 8),
        ("Lambda.TooManyRequestsException", 3, "FAILED", None),
        ("ValueError", 0, "FAILED", None),  # a bug in the solver: retrying cannot help
    ],
)
def test_solve_retries_only_transient_errors(outputs, error, retries_so_far, status, wait):
    """Step Functions evaluates the deployed state against a mocked error; no Lambda runs."""
    sfn = boto3.client("stepfunctions", REGION)
    workflow = sfn.describe_state_machine(stateMachineArn=outputs["SeatingWorkflowArn"])
    result = sfn.test_state(
        definition=workflow["definition"],
        stateName="Solve seating",
        input="{}",
        inspectionLevel="DEBUG",
        mock={"errorOutput": {"error": error, "cause": "mocked"}},
        stateConfiguration={"retrierRetryCount": retries_so_far},
    )
    assert (result["status"], result["error"]) == (status, error)
    details = result["inspectionData"].get("errorDetails", {})
    assert details.get("retryBackoffIntervalSeconds") == wait


def random_password():
    return f"a1{secrets.token_urlsafe(24)}"


@pytest.fixture(scope="module")
def token(outputs):
    """Sign in the way the website does, as a throwaway user."""
    cognito = boto3.client("cognito-idp", REGION)
    user = {"UserPoolId": outputs["UserPoolId"], "Username": f"test-{uuid.uuid4()}"}
    password = random_password()
    cognito.admin_create_user(**user, MessageAction="SUPPRESS")
    try:
        cognito.admin_set_user_password(**user, Password=password, Permanent=True)
        yield cognito.initiate_auth(
            ClientId=outputs["WebClientId"],
            AuthFlow="USER_PASSWORD_AUTH",
            AuthParameters={"USERNAME": user["Username"], "PASSWORD": password},
        )["AuthenticationResult"]["AccessToken"]
    finally:
        cognito.admin_delete_user(**user)


def call(url, body=None, token=None, method=None):
    data = None if body is None else json.dumps(body).encode()
    headers = {"content-type": "application/json"}
    if token:
        headers["authorization"] = f"Bearer {token}"
    request = urllib.request.Request(url, data, headers, method=method)
    with urllib.request.urlopen(request, timeout=30) as reply:
        return reply.status, json.load(reply)


def test_api_starts_a_run_and_returns_its_result(outputs, payload, saved_plans, token):
    url = f"{outputs['SeatingApiUrl']}/seatings"
    status, started = call(url, payload, token)
    assert status == 202

    deadline = time.monotonic() + 60
    while (reply := call(f"{url}/{started['id']}", token=token)[1])["state"] == "running":
        assert time.monotonic() < deadline, "run did not finish"
        time.sleep(1)

    assert reply["state"] == "done"
    assert reply["result"]["assignment"]["rohan"] == "T2"
    assert [p["plan_id"] for p in saved_plans()] == [reply["result"]["plan_id"]]


@pytest.mark.parametrize("bad_token", [None, "not-a-token"])
def test_api_requires_sign_in(outputs, payload, saved_plans, bad_token):
    url = f"{outputs['SeatingApiUrl']}/seatings"
    for args in ((url, payload), (f"{url}/{'0' * 32}",)):
        with pytest.raises(urllib.error.HTTPError) as e:
            call(*args, token=bad_token)
        assert e.value.code == 401
    assert saved_plans() == []


def test_strangers_cannot_sign_up(outputs):
    cognito = boto3.client("cognito-idp", REGION)
    with pytest.raises(cognito.exceptions.NotAuthorizedException):
        cognito.sign_up(
            ClientId=outputs["WebClientId"], Username="stranger", Password=random_password()
        )


def test_api_rejects_a_bad_request(outputs, token):
    with pytest.raises(urllib.error.HTTPError) as e:
        call(f"{outputs['SeatingApiUrl']}/seatings", {"event_id": "demo"}, token)
    assert e.value.code == 400


def test_events_are_saved_per_revision(outputs, token):
    """Each test run signs in as a new user, so its events are invisible to everyone else."""
    events = f"{outputs['SeatingApiUrl']}/events"
    url = f"{events}/{uuid.uuid4()}"
    event = {"name": "Test wedding", "date": "2026-12-20", "guests": [], "tables": []}
    try:
        assert call(url, {"rev": 0, "event": event}, token, "PUT") == (200, {"rev": 1})
        assert call(url, token=token) == (200, {"rev": 1, "event": event})
        assert [e["name"] for e in call(events, token=token)[1]["events"]] == ["Test wedding"]
        with pytest.raises(urllib.error.HTTPError) as e:
            call(url, {"rev": 0, "event": event}, token, "PUT")
        assert e.value.code == 409
    finally:
        assert call(url, token=token, method="DELETE")[0] == 200
    assert call(events, token=token)[1]["events"] == []


def test_events_require_sign_in(outputs):
    with pytest.raises(urllib.error.HTTPError) as e:
        call(f"{outputs['SeatingApiUrl']}/events")
    assert e.value.code == 401


def test_site_can_preflight_authorized_requests(outputs):
    origin = os.environ.get("SEATMAP_SITE_ORIGIN")
    if not origin:
        pytest.skip("set SEATMAP_SITE_ORIGIN to check the deployed website")
    request = urllib.request.Request(
        outputs["SeatingApiUrl"].rstrip("/") + "/seatings",
        method="OPTIONS",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "authorization,content-type",
        },
    )
    with urllib.request.urlopen(request, timeout=10) as response:
        assert response.headers["Access-Control-Allow-Origin"] == origin
        assert "POST" in response.headers["Access-Control-Allow-Methods"]
        allowed = response.headers["Access-Control-Allow-Headers"].lower().split(",")
        assert {"authorization", "content-type"} <= {header.strip() for header in allowed}
