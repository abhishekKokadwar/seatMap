"""Unit tests for the event routes, with an in-memory DynamoDB table."""

import importlib
import json

import pytest
from botocore.exceptions import ClientError

EVENT = {"name": "Mehta wedding", "date": "2026-12-20", "venue": "Jaipur"}
EVENT |= {"guests": [{"id": "a"}], "tables": [{"id": "T01"}, {"id": "T02"}]}


class FakeTable:
    def __init__(self):
        self.items = {}

    def get_item(self, Key, **_):
        item = self.items.get((Key["owner"], Key["event_id"]))
        return {"Item": item} if item else {}

    def update_item(self, Key, ExpressionAttributeValues, **_):
        key = (Key["owner"], Key["event_id"])
        values = ExpressionAttributeValues
        item = self.items.get(key, {})
        if item.get("rev") != values.get(":rev") or (
            ":snapshot" in values and item.get("publication") != values.get(":previous")
        ):
            raise ClientError({"Error": {"Code": "ConditionalCheckFailedException"}}, "PutItem")
        if ":snapshot" in values:
            item["publication"] = values[":snapshot"]
        else:
            item.update(Key | {k[5:]: v for k, v in values.items() if k.startswith(":new_")})
        self.items[key] = item

    def delete_item(self, Key):
        self.items.pop((Key["owner"], Key["event_id"]), None)

    def query(self, ExpressionAttributeValues, ExclusiveStartKey=None, **_):
        """One item per page, so the caller has to follow LastEvaluatedKey."""
        owner = ExpressionAttributeValues[":owner"]
        mine = [i for (o, _), i in sorted(self.items.items()) if o == owner]
        at = ExclusiveStartKey or 0
        more = {"LastEvaluatedKey": at + 1} if at + 1 < len(mine) else {}
        return {"Items": mine[at : at + 1]} | more


@pytest.fixture
def call(monkeypatch):
    monkeypatch.setenv("STATE_MACHINE_ARN", "arn")
    monkeypatch.setenv("EVENTS_TABLE", "events")
    monkeypatch.setenv("AWS_DEFAULT_REGION", "ap-south-1")
    app = importlib.import_module("app")
    monkeypatch.setattr(app.events, "table", FakeTable())

    def send(route, event_id=None, body=None, user="asha"):
        reply = app.handler(
            {
                "routeKey": route,
                "pathParameters": {"id": event_id},
                "body": json.dumps(body),
                "requestContext": {"authorizer": {"jwt": {"claims": {"sub": user}}}},
            }
        )
        return reply["statusCode"], json.loads(reply["body"])

    return send


def save(call, rev=0, event=EVENT, event_id="e1", **extra):
    return call("PUT /events/{id}", event_id, {"rev": rev, "event": event}, **extra)


def test_an_event_round_trips(call):
    assert save(call) == (200, {"rev": 1})
    assert call("GET /events/{id}", "e1") == (200, {"rev": 1, "event": EVENT})


def test_the_list_summarises_every_event_by_date(call):
    save(call, event_id="later")
    save(call, event_id="sooner", event=EVENT | {"date": "2026-12-01", "seating": {"a": "T01"}})
    status, reply = call("GET /events")
    assert status == 200
    assert [(e["id"], e["seated"]) for e in reply["events"]] == [("sooner", True), ("later", False)]
    assert reply["events"][1] == {
        "id": "later",
        "rev": 1,
        "name": "Mehta wedding",
        "date": "2026-12-20",
        "venue": "Jaipur",
        "guests": 1,
        "tables": 2,
        "seated": False,
    }


def test_a_stale_save_is_refused(call):
    save(call)
    assert save(call, rev=1, event=EVENT | {"name": "Newer"}) == (200, {"rev": 2})
    for stale in (0, 1):
        assert save(call, rev=stale, event=EVENT | {"name": "Stale"})[0] == 409
    assert call("GET /events/{id}", "e1")[1]["event"]["name"] == "Newer"


def test_users_only_reach_their_own_events(call):
    save(call)
    assert call("GET /events", user="ravi") == (200, {"events": []})
    assert call("GET /events/{id}", "e1", user="ravi")[0] == 404
    call("DELETE /events/{id}", "e1", user="ravi")
    assert call("GET /events/{id}", "e1")[0] == 200


def test_a_deleted_event_is_gone(call):
    save(call)
    assert call("DELETE /events/{id}", "e1") == (200, {})
    assert call("GET /events/{id}", "e1")[0] == 404


@pytest.mark.parametrize(
    ("body", "status"),
    [
        ([], 400),
        ({"rev": 0}, 400),
        ({"rev": True, "event": EVENT}, 400),
        ({"rev": -1, "event": EVENT}, 400),
        ({"rev": 0, "event": EVENT | {"name": "  "}}, 400),
        ({"rev": 0, "event": EVENT | {"name": "x" * 101}}, 400),
        ({"rev": 0, "event": EVENT | {"venue": 5}}, 400),
        ({"rev": 0, "event": EVENT | {"date": "20 December"}}, 400),
        ({"rev": 0, "event": EVENT | {"date": None}}, 400),
        ({"rev": 0, "event": EVENT | {"guests": 3}}, 400),
        ({"rev": 0, "event": EVENT | {"notes": "x" * 400_000}}, 413),
    ],
)
def test_bad_events_are_not_saved(call, body, status):
    got, reply = call("PUT /events/{id}", "e1", body)
    assert got == status
    assert reply["error"]
    assert call("GET /events") == (200, {"events": []})


def test_event_ids_are_checked(call):
    assert save(call, event_id="a/b")[0] == 400


PUBLISH = "POST /events/{id}/published"
ROSTER = "GET /events/{id}/published"
SEATED = EVENT | {
    "tables": [{"id": t, "seats": 2, "warm": True} for t in ("T01", "T02")],
    "guests": [{"id": "a", "name": "Nani", "needs_warm": True}],
    "seating": {"status": "optimal", "stale": False, "assignment": {"a": "T01"}},
}


def test_publication_is_a_private_versioned_copy(call):
    save(call, event=SEATED)
    assert call(ROSTER, "e1") == (200, {"publication": None})
    assert call(PUBLISH, "e1", {"rev": 0})[0] == 409
    snapshot = {
        "publication": {
            "version": 1,
            "guests": [{"id": "a", "name": "Nani", "wheelchair": False}],
            "assignment": {"a": "T01"},
        }
    }
    assert call(PUBLISH, "e1", {"rev": 1}) == (200, snapshot)
    edited = SEATED | {"guests": [{"id": "a", "name": "Changed"}, {"id": "b", "name": "New"}]}
    assert save(call, rev=1, event=edited)[0] == 200
    assert call(ROSTER, "e1") == (200, snapshot)
    assert call(PUBLISH, "e1", {"rev": 2}) == (200, snapshot)
    assert call(ROSTER, "e1", user="another")[0] == 404
    assert call(PUBLISH, "e1", {"rev": 2}, user="another")[0] == 404


@pytest.mark.parametrize(
    "change", [{"stale": True}, {"assignment": {}}, {"assignment": {"a": "missing"}}]
)
def test_publication_requires_complete_current_seating(call, change):
    save(call, event=SEATED | {"seating": SEATED["seating"] | change})
    assert call(PUBLISH, "e1", {"rev": 1})[0] == 409
    assert call(ROSTER, "e1")[1]["publication"] is None


def test_wheelchair_requirement_changes_only_on_republication(call):
    guest = SEATED["guests"][0]
    event = SEATED | {
        "tables": [SEATED["tables"][0] | {"wheelchair_spaces": 1}],
        "guests": [guest | {"wheelchair": True}],
    }
    save(call, event=event)
    first = call(PUBLISH, "e1", {"rev": 1})[1]
    assert first["publication"]["guests"] == [{"id": "a", "name": "Nani", "wheelchair": True}]
    draft = SEATED | {"seating": SEATED["seating"] | {"baseVersion": 1}}
    save(call, rev=1, event=draft)
    assert call(ROSTER, "e1")[1] == first
    second = call(PUBLISH, "e1", {"rev": 2, "baseVersion": 1})[1]
    assert second["publication"]["guests"][0]["wheelchair"] is False
    assert call(ROSTER, "e1")[1] == second


def test_publish_repair_checks_both_revision_and_publication(call):
    save(call, event=SEATED)
    first = call(PUBLISH, "e1", {"rev": 1})[1]
    draft = SEATED | {"seating": SEATED["seating"] | {"baseVersion": 1, "assignment": {"a": "T02"}}}
    save(call, rev=1, event=draft)
    assert call(ROSTER, "e1")[1] == first
    assert call(PUBLISH, "e1", {"rev": 1, "baseVersion": 1})[0] == 409
    status, result = call(PUBLISH, "e1", {"rev": 2, "baseVersion": 1})
    assert status == 200 and result["publication"]["version"] == 2
    assert result["publication"]["assignment"] == {"a": "T02"}
    save(call, rev=2, event=draft)
    for version in (1, 2):
        assert call(PUBLISH, "e1", {"rev": 3, "baseVersion": version})[0] == 409
    assert call(ROSTER, "e1")[1] == result


def test_overcapacity_repair_preserves_published_snapshot(call):
    save(call, event=SEATED)
    status, original = call(PUBLISH, "e1", {"rev": 1})
    assert status == 200
    guests = SEATED["guests"] + [{"id": g, "name": g} for g in ("b", "c")]
    seating = SEATED["seating"] | {"baseVersion": 1, "assignment": {g["id"]: "T01" for g in guests}}
    save(call, rev=1, event=SEATED | {"guests": guests, "seating": seating})
    status, error = call(PUBLISH, "e1", {"rev": 2, "baseVersion": 1})
    assert status == 409 and "H2 T01" in error["error"]
    assert call(ROSTER, "e1") == (200, original)


@pytest.mark.parametrize(("warm", "reason"), [(False, "H4"), ("false", "tables[0].warm")])
def test_publication_rechecks_warmth_and_field_types(call, warm, reason):
    event = SEATED | {"tables": [{"id": "T01", "seats": 1, "warm": warm}]}
    save(call, event=event)
    status, error = call(PUBLISH, "e1", {"rev": 1})
    assert status == 409 and reason in error["error"]
    assert call(ROSTER, "e1")[1]["publication"] is None


def test_publication_rejects_a_guest_moved_off_their_lock(call):
    save(call, event=SEATED | {"locks": {"a": "T02"}})
    status, error = call(PUBLISH, "e1", {"rev": 1})
    assert status == 409 and "H7" in error["error"]
    assert call(ROSTER, "e1")[1]["publication"] is None
