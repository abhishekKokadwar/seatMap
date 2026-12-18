"""HTTP API: store events, start a seating run, then poll for its result."""

import base64
import json
import os
import re
import uuid

import boto3
import events
from errors import BadRequest
from seatmap_core.budget import DEFAULT_TIME_LIMIT, request_seconds

STATE_MACHINE_ARN = os.environ["STATE_MACHINE_ARN"]
IMPORT_MACHINE_ARN = os.environ.get("IMPORT_MACHINE_ARN", "")
MAX_INPUT_BYTES = 256 * 1024  # Step Functions input limit
MAX_GUESTS = 1000
MAX_TABLES = 100
EVENT_ID = re.compile(r"[A-Za-z0-9_-]{1,64}")
RUN_ID = re.compile(r"[0-9a-f]{32}")

sfn = boto3.client("stepfunctions")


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


def result(run_id: str, owner: str, machine: str = "", what: str = "seating") -> dict:
    if not RUN_ID.fullmatch(run_id):
        raise BadRequest(f"{what} not found", 404)
    arn = (machine or STATE_MACHINE_ARN).replace(":stateMachine:", ":execution:") + f":{run_id}"
    try:
        run = sfn.describe_execution(executionArn=arn)
    except sfn.exceptions.ExecutionDoesNotExist:
        raise BadRequest(f"{what} not found", 404) from None
    if json.loads(run.get("input", "{}")).get("owner") != owner:
        raise BadRequest(f"{what} not found", 404)
    if run["status"] == "RUNNING":
        return _reply(200, {"state": "running"})
    if run["status"] == "SUCCEEDED":
        return _reply(200, {"state": "done", "result": json.loads(run["output"])})
    return _reply(200, {"state": "failed"})  # details stay in the Step Functions console


def start_import(event: dict) -> dict:
    """Ask Claude on Bedrock to read a guest list; the planner reviews it before adding."""
    if not IMPORT_MACHINE_ARN:
        raise BadRequest("Reading guest lists is not set up here.", 404)
    body = _request_body(event)
    text, image = body.get("text"), body.get("image")
    if set(body) - {"text", "image"} or (text is None) == (image is None):
        raise BadRequest("send either text or image")
    if text is not None and (not isinstance(text, str) or not text.strip()):
        raise BadRequest("text must be a non-empty string")
    if image is not None and not (
        isinstance(image, dict)
        and set(image) == {"media_type", "data"}
        and all(isinstance(v, str) for v in image.values())
    ):
        raise BadRequest("image must have media_type and data")
    owner = event["requestContext"]["authorizer"]["jwt"]["claims"]["sub"]
    text = json.dumps(body | {"owner": owner})
    if len(text) > MAX_INPUT_BYTES:
        raise BadRequest("That photo is too large. Try a smaller one.", 413)
    run_id = uuid.uuid4().hex
    sfn.start_execution(stateMachineArn=IMPORT_MACHINE_ARN, name=run_id, input=text)
    return _reply(202, {"id": run_id})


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
            if not IMPORT_MACHINE_ARN:
                raise BadRequest("guest list not found", 404)
            return result(event["pathParameters"]["id"], owner, IMPORT_MACHINE_ARN, "guest list")
        return result(event["pathParameters"]["id"], owner)
    except BadRequest as e:
        return _reply(e.status, {"error": str(e)})
