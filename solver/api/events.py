"""Wedding events, stored per signed-in user.

An event is one JSON document the website edits as a whole. Each save names the revision
it was based on, so a stale tab cannot overwrite newer work.
"""

import json
import os
from datetime import date

import boto3
from botocore.exceptions import ClientError
from errors import BadRequest
from seatmap_core.check import violations
from seatmap_core.domain import validate
from seatmap_core.input import parse_event

MAX_EVENT_BYTES = 350 * 1024  # DynamoDB items stop at 400 KB
SUMMARY = ("name", "date", "venue", "guests", "tables", "seated")

table = boto3.resource("dynamodb").Table(os.environ["EVENTS_TABLE"])


def _check_item_size_error(error: ClientError) -> None:
    detail = error.response["Error"]
    if detail["Code"] == "ValidationException" and "item size" in detail["Message"].lower():
        raise BadRequest("event and published roster exceed the storage limit", 413) from error


def _text(body: dict, key: str, most: int, required: bool = False) -> str:
    value = body.get(key, "")
    if not isinstance(value, str) or len(value) > most or (required and not value.strip()):
        raise BadRequest(f"{key} must be text of at most {most} characters")
    return value.strip()


def _date(body: dict) -> str:
    try:
        return date.fromisoformat(body.get("date")).isoformat()
    except (TypeError, ValueError):
        raise BadRequest("date must look like 2026-12-20") from None


def _count(body: dict, key: str) -> int:
    if not isinstance(body.get(key), list):
        raise BadRequest(f"{key} must be a list")
    return len(body[key])


def _summary(item: dict) -> dict:
    numbers = {k: int(item[k]) for k in ("guests", "tables", "rev")}
    return {"id": item["event_id"], **{k: item[k] for k in SUMMARY}, **numbers}


def list_all(owner: str) -> dict:
    query = {
        "KeyConditionExpression": "#owner = :owner",
        "ProjectionExpression": "event_id, rev, " + ", ".join(f"#{k}" for k in SUMMARY),
        "ExpressionAttributeNames": {"#owner": "owner"} | {f"#{k}": k for k in SUMMARY},
        "ExpressionAttributeValues": {":owner": owner},
        "ConsistentRead": True,
    }
    items = []
    while True:
        page = table.query(**query)
        items += page["Items"]
        if "LastEvaluatedKey" not in page:
            break
        query["ExclusiveStartKey"] = page["LastEvaluatedKey"]
    return {"events": sorted(map(_summary, items), key=lambda e: (e["date"], e["name"]))}


def load(owner: str, event_id: str) -> dict:
    item = table.get_item(Key={"owner": owner, "event_id": event_id}, ConsistentRead=True)
    if "Item" not in item:
        raise BadRequest("event not found", 404)
    return {"rev": int(item["Item"]["rev"]), "event": json.loads(item["Item"]["data"])}


def save(owner: str, event_id: str, body: dict) -> dict:
    """Create the event (rev 0) or replace the revision the caller last saw."""
    rev, event = body.get("rev"), body.get("event")
    if type(rev) is not int or rev < 0:
        raise BadRequest("rev must be the revision you loaded, or 0 for a new event")
    if not isinstance(event, dict):
        raise BadRequest("event must be a JSON object")
    item = {
        "owner": owner,
        "event_id": event_id,
        "rev": rev + 1,
        "name": _text(event, "name", 100, required=True),
        "date": _date(event),
        "venue": _text(event, "venue", 200),
        "guests": _count(event, "guests"),
        "tables": _count(event, "tables"),
        "seated": bool(event.get("seating")),
        "data": json.dumps(event, ensure_ascii=False),
    }
    if len(item["data"].encode()) > MAX_EVENT_BYTES:
        raise BadRequest("event is too large", 413)
    condition = {"ConditionExpression": "attribute_not_exists(event_id)"}
    if rev:
        condition = {
            "ConditionExpression": "rev = :rev",
            "ExpressionAttributeValues": {":rev": rev},
        }
    try:
        # Update only editable fields. The publication attribute has its own lifecycle.
        fields = [k for k in item if k not in ("owner", "event_id")]
        values = condition.pop("ExpressionAttributeValues", {})
        table.update_item(
            Key={"owner": owner, "event_id": event_id},
            UpdateExpression="SET " + ", ".join(f"#{k} = :new_{k}" for k in fields),
            ExpressionAttributeNames={f"#{k}": k for k in fields},
            ExpressionAttributeValues=values | {f":new_{k}": item[k] for k in fields},
            **condition,
        )
    except ClientError as e:
        _check_item_size_error(e)
        if e.response["Error"]["Code"] != "ConditionalCheckFailedException":
            raise
        raise BadRequest("this event was changed somewhere else", 409) from None
    return {"rev": rev + 1}


def published(owner: str, event_id: str) -> dict:
    item = table.get_item(
        Key={"owner": owner, "event_id": event_id},
        ProjectionExpression="event_id, publication",
        ConsistentRead=True,
    ).get("Item")
    if item is None:
        raise BadRequest("event not found", 404)
    return {"publication": json.loads(item["publication"]) if "publication" in item else None}


def publish(owner: str, event_id: str, body: dict) -> dict:
    key = {"owner": owner, "event_id": event_id}
    item = table.get_item(Key=key, ConsistentRead=True).get("Item")
    if item is None:
        raise BadRequest("event not found", 404)
    current = json.loads(item["publication"]) if "publication" in item else None
    base = body.get("baseVersion", 0)
    if type(base) is not int or base < 0:
        raise BadRequest("Invalid publication version")
    if current and base == 0:
        return {"publication": current}
    if base != (current["version"] if current else 0):
        raise BadRequest("The published plan changed. Reload before publishing.", 409)
    if type(body.get("rev")) is not int or body["rev"] != item["rev"]:
        raise BadRequest("The event changed. Reload before publishing.", 409)
    event = json.loads(item["data"])
    seating = event.get("seating") or {}
    assignment = seating.get("assignment") if isinstance(seating, dict) else None
    if (
        not isinstance(seating, dict)
        or seating.get("status") not in ("feasible", "optimal")
        or seating.get("baseVersion", 0) != base
        or seating.get("stale", True)
        or not event["guests"]
        or not isinstance(assignment, dict)
    ):
        raise BadRequest("Generate a current seating before publishing.", 409)
    guests = event["guests"]
    if not all(
        isinstance(g, dict) and isinstance(g.get("id"), str) and isinstance(g.get("name"), str)
        for g in guests
    ):
        raise BadRequest("Every guest needs an ID and a display name before publishing.", 409)
    tables = {
        t["id"] for t in event["tables"] if isinstance(t, dict) and isinstance(t.get("id"), str)
    }
    if (
        len(assignment) != len(guests)
        or set(assignment) != {g["id"] for g in guests}
        or any(not isinstance(t, str) or t not in tables for t in assignment.values())
    ):
        raise BadRequest("Every guest needs an assigned table before publishing.", 409)
    try:
        domain_event = parse_event(event)
        validate(domain_event)
    except ValueError as exc:
        raise BadRequest(str(exc), 409) from exc
    if problems := violations(domain_event, assignment):
        raise BadRequest(f"Cannot publish: {problems[0]}", 409)
    publication = {
        "version": base + 1,
        "guests": [
            {"id": g.id, "name": g.name, "wheelchair": g.wheelchair} for g in domain_event.guests
        ],
        "assignment": assignment,
    }
    try:
        table.update_item(
            Key=key,
            UpdateExpression="SET publication = :snapshot",
            ConditionExpression="rev = :rev AND "
            + ("publication = :previous" if current else "attribute_not_exists(publication)"),
            ExpressionAttributeValues={
                ":rev": body["rev"],
                **({":previous": item["publication"]} if current else {}),
                ":snapshot": json.dumps(publication, ensure_ascii=False, separators=(",", ":")),
            },
        )
    except ClientError as e:
        _check_item_size_error(e)
        if e.response["Error"]["Code"] != "ConditionalCheckFailedException":
            raise
        latest = published(owner, event_id)
        if latest["publication"] and latest["publication"] == publication:
            return latest
        raise BadRequest("The event changed. Reload before publishing.", 409) from None
    return {"publication": publication}


def delete(owner: str, event_id: str) -> dict:
    table.delete_item(Key={"owner": owner, "event_id": event_id})
    return {}
