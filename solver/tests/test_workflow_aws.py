"""End-to-end tests for the deployed workflow and HTTP API.

They call real AWS, so they only run when SEATMAP_STACK names a deployed stack:
    SEATMAP_STACK=seatmap pytest tests/test_workflow_aws.py
"""

import json
import os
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
    assert out["messages"] == ["2 guests need a wheelchair space; the venue has 1."]
    assert saved_plans() == []


def call(url, body=None):
    data = None if body is None else json.dumps(body).encode()
    request = urllib.request.Request(url, data, {"content-type": "application/json"})
    with urllib.request.urlopen(request, timeout=30) as reply:
        return reply.status, json.load(reply)


def test_api_starts_a_run_and_returns_its_result(outputs, payload, saved_plans):
    url = f"{outputs['SeatingApiUrl']}/seatings"
    status, started = call(url, payload)
    assert status == 202

    deadline = time.monotonic() + 60
    while (reply := call(f"{url}/{started['id']}")[1])["state"] == "running":
        assert time.monotonic() < deadline, "run did not finish"
        time.sleep(1)

    assert reply["state"] == "done"
    assert reply["result"]["assignment"]["rohan"] == "T2"
    assert [p["plan_id"] for p in saved_plans()] == [reply["result"]["plan_id"]]


def test_api_rejects_a_bad_request(outputs):
    with pytest.raises(urllib.error.HTTPError) as e:
        call(f"{outputs['SeatingApiUrl']}/seatings", {"event_id": "demo"})
    assert e.value.code == 400
