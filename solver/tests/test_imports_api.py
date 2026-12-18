"""POST /imports and GET /imports/{id}: guest lists read by Claude on Bedrock."""

import json

import pytest
from test_api import ARN, FakeStepFunctions, api, context  # noqa: F401

IMPORTS = "arn:aws:states:ap-south-1:123456789012:stateMachine:imports"


@pytest.fixture
def imports(api, monkeypatch):  # noqa: F811
    monkeypatch.setattr(api, "IMPORT_MACHINE_ARN", IMPORTS)
    return api


def call(app, route, body=None, run_id=None, user="asha"):
    event = {"routeKey": route, "requestContext": context(user)}
    if body is not None:
        event["body"] = json.dumps(body)
    if run_id:
        event["pathParameters"] = {"id": run_id}
    reply = app.handler(event)
    return reply["statusCode"], json.loads(reply["body"])


def test_start_reads_text_on_the_import_workflow(imports):
    status, body = call(imports, "POST /imports", {"text": "Kamla Mehta\nRaj Mehta"})
    assert status == 202
    run = imports.sfn.started[0]
    assert run["stateMachineArn"] == IMPORTS and run["name"] == body["id"]
    assert json.loads(run["input"]) == {"text": "Kamla Mehta\nRaj Mehta", "owner": "asha"}


def test_start_accepts_a_photo(imports):
    photo = {"media_type": "image/jpeg", "data": "aGVsbG8="}
    assert call(imports, "POST /imports", {"image": photo})[0] == 202


@pytest.mark.parametrize(
    "body, status",
    [
        ({}, 400),
        ({"text": "a", "image": {"media_type": "image/png", "data": "x"}}, 400),
        ({"text": "  "}, 400),
        ({"text": 4}, 400),
        ({"image": "x"}, 400),
        ({"image": {"media_type": "image/png"}}, 400),
        ({"text": "a", "owner": "someone-else"}, 400),
        ({"image": {"media_type": "image/png", "data": "x" * 300_000}}, 413),
    ],
)
def test_bad_imports_never_start(imports, body, status):
    assert call(imports, "POST /imports", body)[0] == status
    assert imports.sfn.started == []


def test_only_the_reader_can_poll_and_gets_the_result(imports):
    _, body = call(imports, "POST /imports", {"text": "x"})
    arn = IMPORTS.replace(":stateMachine:", ":execution:") + f":{body['id']}"
    output = {"status": "done", "guests": [{"name": "Kamla Mehta"}], "knows": [], "unsure": []}
    imports.sfn.runs[arn] = {
        "status": "SUCCEEDED",
        "input": json.dumps({"text": "x", "owner": "asha"}),
        "output": json.dumps(output),
    }
    assert call(imports, "GET /imports/{id}", run_id=body["id"]) == (
        200,
        {"state": "done", "result": output},
    )
    assert call(imports, "GET /imports/{id}", run_id=body["id"], user="ravi")[0] == 404


def test_a_seating_run_id_is_not_a_guest_list(imports):
    _, body = call(imports, "POST /imports", {"text": "x"})
    seating = ARN.replace(":stateMachine:", ":execution:") + f":{body['id']}"
    imports.sfn.runs[seating] = {"status": "RUNNING", "input": json.dumps({"owner": "asha"})}
    assert call(imports, "GET /imports/{id}", run_id=body["id"])[0] == 404


def test_without_the_import_workflow_the_routes_say_so(api):  # noqa: F811
    assert call(api, "POST /imports", {"text": "x"})[0] == 404
    assert call(api, "GET /imports/{id}", run_id="0" * 32)[0] == 404
