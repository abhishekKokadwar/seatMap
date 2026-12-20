"""POST /imports and GET /imports/{id}: guest lists read by Claude on Bedrock."""

import io
import json

import pytest
from botocore.exceptions import ClientError
from test_api import ARN, FakeStepFunctions, api, context  # noqa: F401

IMPORTS = "arn:aws:states:ap-south-1:123456789012:stateMachine:imports"


class FakeS3:
    class exceptions:
        class NoSuchKey(Exception):
            pass

    def __init__(self):
        self.objects = {}

    def put_object(self, Bucket, Key, Body, ContentType):
        assert Bucket == "uploads"
        self.objects[Key] = Body

    def get_object(self, Bucket, Key):
        if Key not in self.objects:
            raise self.exceptions.NoSuchKey()
        return {"Body": io.BytesIO(self.objects[Key].encode())}


class FakeCounters:
    """DynamoDB's conditional ADD, as the daily read counter uses it."""

    def __init__(self):
        self.items = {}

    def update_item(self, Key, ConditionExpression, ExpressionAttributeValues, **_):
        key = (Key["owner"], Key["event_id"])
        item = self.items.get(key, {})
        if "count" in item and item["count"] >= ExpressionAttributeValues[":most"]:
            error = {"Error": {"Code": "ConditionalCheckFailedException", "Message": "no"}}
            raise ClientError(error, "UpdateItem")
        item["count"] = item.get("count", 0) + ExpressionAttributeValues[":one"]
        item.setdefault("expires", ExpressionAttributeValues[":expires"])
        self.items[key] = item


@pytest.fixture
def imports(api, monkeypatch):  # noqa: F811
    monkeypatch.setattr(api, "IMPORT_MACHINE_ARN", IMPORTS)
    monkeypatch.setattr(api, "IMPORT_BUCKET", "uploads")
    monkeypatch.setattr(api, "s3", FakeS3())
    monkeypatch.setattr(api.events, "table", FakeCounters())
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
    key = f"imports/{body['id']}"
    assert json.loads(run["input"]) == {"owner": "asha", "key": key}
    assert json.loads(imports.s3.objects[f"{key}/request.json"]) == {
        "text": "Kamla Mehta\nRaj Mehta"
    }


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
        ({"text": "a", "known": "Meera"}, 400),
        ({"text": "a", "known": [""]}, 400),
        ({"text": "a", "known": ["x" * 101]}, 400),
        ({"text": "a", "known": ["a"] * 1001}, 400),
    ],
)
def test_bad_imports_never_start(imports, body, status):
    assert call(imports, "POST /imports", body)[0] == status
    assert imports.sfn.started == [] and imports.s3.objects == {}


def test_only_the_reader_can_poll_and_gets_the_result(imports):
    _, body = call(imports, "POST /imports", {"text": "x"})
    arn = IMPORTS.replace(":stateMachine:", ":execution:") + f":{body['id']}"
    output = {"status": "done", "guests": [{"name": "Kamla Mehta"}], "knows": [], "unsure": []}
    key = f"imports/{body['id']}"
    imports.s3.objects[f"{key}/result.json"] = json.dumps(output)
    imports.sfn.runs[arn] = {
        "status": "SUCCEEDED",
        "input": json.dumps({"owner": "asha", "key": key}),
        "output": json.dumps({"status": "done"}),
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


def test_a_result_that_has_expired_reads_as_failed(imports):
    _, body = call(imports, "POST /imports", {"text": "x"})
    arn = IMPORTS.replace(":stateMachine:", ":execution:") + f":{body['id']}"
    imports.sfn.runs[arn] = {
        "status": "SUCCEEDED",
        "input": json.dumps({"owner": "asha", "key": f"imports/{body['id']}"}),
        "output": json.dumps({"status": "done"}),
    }
    assert call(imports, "GET /imports/{id}", run_id=body["id"]) == (200, {"state": "failed"})


def test_guest_names_never_enter_step_functions(imports):
    call(imports, "POST /imports", {"text": "Kamla Mehta"})
    call(imports, "POST /imports", {"image": {"media_type": "image/jpeg", "data": "aGVsbG8="}})
    for run in imports.sfn.started:
        assert "Kamla" not in run["input"] and "aGVsbG8" not in run["input"]


def test_existing_names_are_stored_with_the_list(imports):
    _, body = call(imports, "POST /imports", {"text": "Dadi sits with Meera", "known": ["Meera"]})
    stored = json.loads(imports.s3.objects[f"imports/{body['id']}/request.json"])
    assert stored == {"text": "Dadi sits with Meera", "known": ["Meera"]}


def test_each_planner_gets_a_daily_allowance_of_reads(imports, monkeypatch):
    monkeypatch.setattr(imports, "IMPORTS_PER_DAY", 3)
    for _ in range(3):
        assert call(imports, "POST /imports", {"text": "x"})[0] == 202
    status, body = call(imports, "POST /imports", {"text": "x"})
    assert status == 429 and "3 lists today" in body["error"]
    assert len(imports.sfn.started) == 3 and len(imports.s3.objects) == 3
    assert call(imports, "POST /imports", {"text": "x"}, user="ravi")[0] == 202


def test_the_allowance_resets_daily_and_the_counter_expires(imports, monkeypatch):
    monkeypatch.setattr(imports, "IMPORTS_PER_DAY", 1)
    day = 1_797_638_400  # 2026-12-19 00:00 UTC
    imports._count_read("asha", now=day)
    with pytest.raises(imports.BadRequest):
        imports._count_read("asha", now=day + 3600)
    imports._count_read("asha", now=day + 86400)
    counters = imports.events.table.items
    assert set(counters) == {("asha#reads", "2026-12-19"), ("asha#reads", "2026-12-20")}
    assert counters[("asha#reads", "2026-12-19")]["expires"] == day + 2 * 86400


def test_other_storage_errors_are_not_mistaken_for_the_limit(imports, monkeypatch):
    def broken(**_):
        raise ClientError({"Error": {"Code": "ProvisionedThroughputExceededException"}}, "x")

    monkeypatch.setattr(imports.events.table, "update_item", broken)
    with pytest.raises(ClientError):
        imports._count_read("asha")
