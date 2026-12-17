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

MAX_EVENT_BYTES = 350 * 1024  # DynamoDB items stop at 400 KB
SUMMARY = ("name", "date", "venue", "guests", "tables", "seated")

table = boto3.resource("dynamodb").Table(os.environ["EVENTS_TABLE"])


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
        table.put_item(Item=item, **condition)
    except ClientError as e:
        if e.response["Error"]["Code"] != "ConditionalCheckFailedException":
            raise
        raise BadRequest("this event was changed somewhere else", 409) from None
    return {"rev": rev + 1}


def delete(owner: str, event_id: str) -> dict:
    table.delete_item(Key={"owner": owner, "event_id": event_id})
    return {}
