"""HTTP API: store events, start a seating run, then poll for its result."""

import base64
import json
import os
import re
import time
import uuid

import boto3
import events
from botocore.exceptions import ClientError
from errors import BadRequest
from seatmap_core.budget import DEFAULT_TIME_LIMIT, request_seconds

STATE_MACHINE_ARN = os.environ["STATE_MACHINE_ARN"]
IMPORT_MACHINE_ARN = os.environ.get("IMPORT_MACHINE_ARN", "")
IMPORT_BUCKET = os.environ.get("IMPORT_BUCKET", "")
# Each read calls Claude on Bedrock, which costs money; this caps one planner's spend per day.
IMPORTS_PER_DAY = int(os.environ.get("IMPORTS_PER_DAY", "30"))
MAX_INPUT_BYTES = 256 * 1024  # Step Functions input limit
MAX_GUESTS = 1000
MAX_TABLES = 100
EVENT_ID = re.compile(r"[A-Za-z0-9_-]{1,64}")
RUN_ID = re.compile(r"[0-9a-f]{32}")

sfn = boto3.client("stepfunctions")
s3 = boto3.client("s3")


def _reply(status: int, body: dict) -> dict:
    return {
        "statusCode": status,
        "headers": {"content-type": "application/json", "cache-control": "no-store"},
        "body": json.dumps(body),
    }


def _reject_constant(name: str):
    raise ValueError(f"{name} is not valid JSON")


def _request_body(event: dict) -> dict:
    raw = event.get("body") or ""
    try:
        if event.get("isBase64Encoded"):
            raw = base64.b64decode(raw).decode()
        body = json.loads(raw, parse_constant=_reject_constant)
    except (ValueError, RecursionError):
        raise BadRequest("body must be valid JSON") from None
    if not isinstance(body, dict):
        raise BadRequest("body must be a JSON object")
    return body


def _event_id(value) -> str:
    if not isinstance(value, str) or not EVENT_ID.fullmatch(value):
        raise BadRequest("event_id must be 1-64 letters, digits, '-' or '_'")
    return value


def _workflow_input(body: dict) -> str:
    """Check the envelope only; the solver validates guests, tables and rules."""
    _event_id(body.get("event_id"))
    for key, most in (("guests", MAX_GUESTS), ("tables", MAX_TABLES)):
        if not isinstance(body.get(key), list):
            raise BadRequest(f"{key} must be a list")
        if len(body[key]) > most:
            raise BadRequest(f"at most {most} {key} are supported", 413)
    try:
        limit = request_seconds(body.get("time_limit", DEFAULT_TIME_LIMIT))
    except ValueError as exc:
        raise BadRequest(str(exc)) from exc
    text = json.dumps(body | {"time_limit": limit})
    if len(text) > MAX_INPUT_BYTES:
        raise BadRequest("request is too large", 413)
    return text


def start(event: dict) -> dict:
    body = _request_body(event)
    if "previous" in body:
        raise BadRequest("Use repair to load the published assignment")
    repair = body.pop("repair", False)
    if not isinstance(repair, bool):
        raise BadRequest("repair must be a boolean")
    owner = event["requestContext"]["authorizer"]["jwt"]["claims"]["sub"]
    body["owner"] = owner
    if repair:
        snapshot = events.published(owner, _event_id(body.get("event_id")))["publication"]
        if snapshot is None:
            raise BadRequest("Publish a seating before requesting a repair.", 409)
        if body.pop("baseVersion", snapshot["version"]) != snapshot["version"]:
            raise BadRequest("The published plan changed. Reload before replanning.", 409)
        body["previous"] = snapshot["assignment"]
    text = _workflow_input(body)
    run_id = uuid.uuid4().hex
    sfn.start_execution(stateMachineArn=STATE_MACHINE_ARN, name=run_id, input=text)
    return _reply(202, {"id": run_id})


def result(run_id: str, owner: str, machine: str = "", what: str = "seating", fetch=None) -> dict:
    if not RUN_ID.fullmatch(run_id):
        raise BadRequest(f"{what} not found", 404)
    arn = (machine or STATE_MACHINE_ARN).replace(":stateMachine:", ":execution:") + f":{run_id}"
    try:
        run = sfn.describe_execution(executionArn=arn)
    except sfn.exceptions.ExecutionDoesNotExist:
        raise BadRequest(f"{what} not found", 404) from None
    started = json.loads(run.get("input", "{}"))
    if started.get("owner") != owner:
        raise BadRequest(f"{what} not found", 404)
    if run["status"] == "RUNNING":
        return _reply(200, {"state": "running"})
    if run["status"] == "SUCCEEDED":
        output = json.loads(run["output"])
        if fetch:
            output = fetch(started)
            if output is None:
                return _reply(200, {"state": "failed"})
        return _reply(200, {"state": "done", "result": output})
    return _reply(200, {"state": "failed"})  # details stay in the Step Functions console


def start_import(event: dict) -> dict:
    """Ask Claude on Bedrock to read a guest list; the planner reviews it before adding."""
    if not (IMPORT_MACHINE_ARN and IMPORT_BUCKET):
        raise BadRequest("Reading guest lists is not set up here.", 404)
    body = _request_body(event)
    text, image = body.get("text"), body.get("image")
    if set(body) - {"text", "image", "known"} or (text is None) == (image is None):
        raise BadRequest("send either text or image")
    known = body.get("known", [])
    if not (
        isinstance(known, list)
        and len(known) <= MAX_GUESTS
        and all(isinstance(n, str) and 0 < len(n) <= 100 for n in known)
    ):
        raise BadRequest("known must be a list of guest names")
    if text is not None and (not isinstance(text, str) or not text.strip()):
        raise BadRequest("text must be a non-empty string")
    if image is not None and not (
        isinstance(image, dict)
        and set(image) == {"media_type", "data"}
        and all(isinstance(v, str) for v in image.values())
    ):
        raise BadRequest("image must have media_type and data")
    owner = event["requestContext"]["authorizer"]["jwt"]["claims"]["sub"]
    text = json.dumps(body)
    if len(text) > MAX_INPUT_BYTES:
        raise BadRequest("That photo is too large. Try a smaller one.", 413)
    _count_read(owner)
    run_id = uuid.uuid4().hex
    # The list goes to a private bucket that forgets it within a day; only its key goes
    # through Step Functions, whose history would otherwise keep it for 90 days.
    key = f"imports/{run_id}"
    s3.put_object(
        Bucket=IMPORT_BUCKET, Key=f"{key}/request.json", Body=text, ContentType="application/json"
    )
    started = json.dumps({"owner": owner, "key": key})
    sfn.start_execution(stateMachineArn=IMPORT_MACHINE_ARN, name=run_id, input=started)
    return _reply(202, {"id": run_id})


def _count_read(owner: str, now: float | None = None) -> None:
    """One more list read today, or 429 once the day's allowance is used.

    The counter lives in the events table under its own partition, so it never shows up as an
    event, and DynamoDB deletes it two days later.
    """
    now = time.time() if now is None else now
    day = time.strftime("%Y-%m-%d", time.gmtime(now))
    try:
        events.table.update_item(
            Key={"owner": f"{owner}#reads", "event_id": day},
            UpdateExpression="ADD #n :one SET expires = if_not_exists(expires, :expires)",
            ConditionExpression="attribute_not_exists(#n) OR #n < :most",
            ExpressionAttributeNames={"#n": "count"},
            ExpressionAttributeValues={
                ":one": 1,
                ":most": IMPORTS_PER_DAY,
                ":expires": int(now) + 2 * 86400,
            },
        )
    except ClientError as error:
        if error.response["Error"]["Code"] != "ConditionalCheckFailedException":
            raise
        raise BadRequest(
            f"You have read {IMPORTS_PER_DAY} lists today. Type the rest in, or try tomorrow.", 429
        ) from None


def _read_list(started: dict) -> dict | None:
    """The reader's answer, which it left next to the upload; None once it has expired."""
    try:
        found = s3.get_object(Bucket=IMPORT_BUCKET, Key=f"{started['key']}/result.json")
    except (KeyError, s3.exceptions.NoSuchKey):
        return None
    return json.loads(found["Body"].read())


def _event_route(event: dict) -> dict:
    """Events belong to the signed-in user, taken from the token API Gateway verified."""
    owner = event["requestContext"]["authorizer"]["jwt"]["claims"]["sub"]
    route = event["routeKey"]
    if route == "GET /events":
        return _reply(200, events.list_all(owner))
    event_id = _event_id(event["pathParameters"]["id"])
    if route == "GET /events/{id}/published":
        return _reply(200, events.published(owner, event_id))
    if route == "POST /events/{id}/published":
        return _reply(200, events.publish(owner, event_id, _request_body(event)))
    if route == "GET /events/{id}":
        return _reply(200, events.load(owner, event_id))
    if route == "PUT /events/{id}":
        return _reply(200, events.save(owner, event_id, _request_body(event)))
    return _reply(200, events.delete(owner, event_id))


def handler(event: dict, context=None) -> dict:
    try:
        if "/events" in event["routeKey"]:
            return _event_route(event)
        if event["routeKey"] == "POST /seatings":
            return start(event)
        owner = event["requestContext"]["authorizer"]["jwt"]["claims"]["sub"]
        if event["routeKey"] == "POST /imports":
            return start_import(event)
        if event["routeKey"] == "GET /imports/{id}":
            if not (IMPORT_MACHINE_ARN and IMPORT_BUCKET):
                raise BadRequest("guest list not found", 404)
            run_id = event["pathParameters"]["id"]
            return result(run_id, owner, IMPORT_MACHINE_ARN, "guest list", _read_list)
        return result(event["pathParameters"]["id"], owner)
    except BadRequest as e:
        return _reply(e.status, {"error": str(e)})
