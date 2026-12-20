"""Guest-list reading with Claude on Bedrock, with the model call replaced by a fake."""

import io
import json
from types import SimpleNamespace

import anthropic
import pytest

import intake
from intake import GuestList


class FakeMessages:
    def __init__(self, output, stop="end_turn"):
        self.output, self.stop, self.sent = output, stop, None

    def parse(self, **kwargs):
        self.sent = kwargs
        return SimpleNamespace(stop_reason=self.stop, parsed_output=self.output)


def fake(output, stop="end_turn"):
    messages = FakeMessages(output, stop)
    return SimpleNamespace(beta=SimpleNamespace(messages=messages)), messages


LIST = GuestList.model_validate(
    {
        "guests": [
            {"name": "Kamla  Mehta", "household": " Mehta ", "needs_draught_free": True},
            {"name": "Raj Mehta", "household": "Mehta"},
            {"name": "raj mehta", "household": "Mehta", "wheelchair": True},
            {"name": "   "},
            {"name": "Ravi Iyer", "wheelchair": True},
        ],
        "knows": [
            {"a": "Ravi Iyer", "b": "Raj  Mehta"},
            {"a": "Raj Mehta", "b": "Ravi Iyer"},
            {"a": "Ravi Iyer", "b": "Nobody"},
        ],
        "unsure": ["Line 4 is smudged", " "],
    }
)


def test_reads_text_and_tidies_the_answer():
    api, messages = fake(LIST)
    result = intake.read_list(text="Kamla Mehta\nRaj Mehta\nRavi Iyer", api=api)
    assert result["status"] == "done"
    assert [g["name"] for g in result["guests"]] == [
        "Kamla Mehta",
        "Raj Mehta",
        "raj mehta",
        "Ravi Iyer",
    ]
    assert result["guests"][0]["household"] == "Mehta"
    assert result["guests"][0]["needs_draught_free"] and result["guests"][2]["wheelchair"]
    assert not result["guests"][1]["wheelchair"]
    assert result["knows"] == []  # A name alone cannot identify which Raj.
    assert "Repeated names" in result["unsure"][0]
    assert result["unsure"][1] == "Line 4 is smudged"
    assert "Shared names" in result["unsure"][2]
    assert messages.sent["model"] == intake.TEXT_MODEL
    assert messages.sent["output_format"] is GuestList
    assert messages.sent["output_config"] == {"effort": "low"}


def test_sends_a_photo_as_an_image_block_to_the_photo_model():
    api, messages = fake(LIST)
    intake.read_list(image={"media_type": "image/jpeg", "data": "aGVsbG8="}, api=api)
    assert messages.sent["model"] == intake.PHOTO_MODEL == "anthropic.claude-opus-5-5"
    first = messages.sent["messages"][0]["content"][0]
    assert first == {
        "type": "image",
        "source": {"type": "base64", "media_type": "image/jpeg", "data": "aGVsbG8="},
    }


@pytest.mark.parametrize(
    "text, image, message",
    [
        (None, None, "either text or one image"),
        ("x", {"media_type": "image/png", "data": "x"}, "either text or one image"),
        ("x" * (intake.MAX_TEXT + 1), None, "at most"),
        (None, {"media_type": "image/gif", "data": "x"}, "JPEG, PNG or WebP"),
        (None, {"media_type": "image/png", "data": "x" * (intake.MAX_IMAGE_CHARS + 1)}, "large"),
    ],
)
def test_bad_input_never_reaches_bedrock(text, image, message, monkeypatch):
    monkeypatch.setattr(intake, "client", lambda: pytest.fail("called Bedrock"))
    s3 = FakeS3({"imports/r/request.json": json.dumps({"text": text, "image": image})})
    assert intake.handler({"key": "imports/r"}, s3=s3) == {"status": "failed"}
    result = json.loads(s3.objects["imports/r/result.json"])
    assert result["status"] == "failed" and message in result["message"]


class FakeS3:
    def __init__(self, objects):
        self.objects = dict(objects)

    def get_object(self, Bucket, Key):
        return {"Body": io.BytesIO(self.objects[Key].encode())}

    def put_object(self, Bucket, Key, Body, ContentType):
        self.objects[Key] = Body

    def delete_object(self, Bucket, Key):
        del self.objects[Key]


def test_the_list_is_deleted_once_read_and_only_the_status_returns(monkeypatch):
    api, _ = fake(LIST)
    monkeypatch.setattr(intake, "client", lambda: api)
    s3 = FakeS3({"imports/r/request.json": json.dumps({"text": "Kamla Mehta"})})
    assert intake.handler({"key": "imports/r"}, s3=s3) == {"status": "done"}
    assert list(s3.objects) == ["imports/r/result.json"]
    assert json.loads(s3.objects["imports/r/result.json"])["guests"][0]["name"] == "Kamla Mehta"


@pytest.mark.parametrize("stop, output", [("refusal", None), ("max_tokens", None)])
def test_unreadable_answers_are_explained(stop, output):
    api, _ = fake(output, stop)
    result = intake.read_list(text="list", api=api)
    assert result["status"] == "failed" and result["message"]


def test_text_goes_to_the_cheaper_text_model():
    api, messages = fake(LIST)
    intake.read_list(text="Kamla Mehta", api=api)
    assert messages.sent["model"] == intake.TEXT_MODEL == "anthropic.claude-haiku-5-5"


def test_client_targets_bedrock():
    c = intake.client()
    assert "bedrock" in str(c.base_url)


def test_unique_relationships_are_retained():
    unique = GuestList(guests=[LIST.guests[1], LIST.guests[-1]], knows=LIST.knows)
    assert intake.tidy(unique)["knows"] == [{"a": "Ravi Iyer", "b": "Raj Mehta", "kind": "knows"}]


def test_large_guest_budget_reaches_transport_within_lambda_window(monkeypatch):
    class RequestPrepared(Exception):
        pass

    def intercept(*args, **kwargs):
        raise RequestPrepared

    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "test")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "test")
    with intake.client() as api:
        assert api.max_retries == 0
        assert 0 < api.timeout < 120
        monkeypatch.setattr(api.beta.messages, "_post", intercept)
        with pytest.raises(RequestPrepared):
            intake.read_list(text="Maya Shah", api=api)


def read_through_storage(request: dict) -> dict:
    """Run the reader the way Step Functions does: the request waits in S3, not in history."""
    s3 = FakeS3({"imports/r/request.json": json.dumps(request)})
    intake.handler({"key": "imports/r"}, s3=s3)
    return json.loads(s3.objects["imports/r/result.json"])


def test_gemini_uses_one_request_and_validates_guest_fields(monkeypatch):
    monkeypatch.setenv("GUEST_READER", "gemini")
    monkeypatch.setenv("GEMINI_API_KEY", "fake")
    calls = []

    def respond(payload, key):
        calls.append(payload)
        text = json.dumps({"guests": [LIST.guests[2].model_dump()]})
        return {"candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": text}]}}]}

    monkeypatch.setattr(intake, "gemini_request", respond)
    result = read_through_storage({"image": {"media_type": "image/png", "data": "aGVsbG8="}})
    assert result["guests"][0]["wheelchair"]
    assert len(calls) == 1
    assert calls[0]["contents"][0]["parts"][0]["inlineData"]["mimeType"] == "image/png"
    assert read_through_storage({"text": "a" * 2001})["status"] == "failed"
    assert len(calls) == 1


def test_gemini_quota_error_never_retries_or_falls_back(monkeypatch):
    from unittest.mock import Mock

    monkeypatch.setenv("GUEST_READER", "gemini")
    monkeypatch.setenv("GEMINI_API_KEY", "fake")
    request = Mock(side_effect=OSError("quota"))
    monkeypatch.setattr(intake, "gemini_request", request)
    monkeypatch.setattr(intake, "client", lambda: pytest.fail("unexpected fallback"))
    result = read_through_storage({"text": "fictional"})
    assert result["status"] == "failed" and "CSV" in result["message"]
    request.assert_called_once()


class NoAccess(FakeMessages):
    """Bedrock as seen by an account that was granted only some models."""

    def __init__(self, output, granted=()):
        super().__init__(output)
        self.granted, self.tried = granted, []

    def parse(self, **kwargs):
        self.tried.append(kwargs["model"])
        if kwargs["model"] not in self.granted:
            # What the SDK raises on a 403; built bare to stay independent of its HTTP library.
            raise anthropic.PermissionDeniedError.__new__(anthropic.PermissionDeniedError)
        return super().parse(**kwargs)


def bedrock(messages):
    return SimpleNamespace(beta=SimpleNamespace(messages=messages))


def test_text_falls_back_to_haiku_4_5_without_effort_when_haiku_5_5_is_not_granted():
    messages = NoAccess(LIST, granted=[intake.TEXT_FALLBACK])
    assert intake.read_list(text="list", api=bedrock(messages))["status"] == "done"
    assert messages.tried == ["anthropic.claude-haiku-5-5", "anthropic.claude-haiku-4-5"]
    assert "output_config" not in messages.sent  # Haiku 4.5 rejects effort


def test_photos_fall_back_to_opus_4_8_when_opus_5_5_is_not_granted():
    messages = NoAccess(LIST, granted=[intake.PHOTO_FALLBACK])
    photo = {"media_type": "image/jpeg", "data": "aGVsbG8="}
    assert intake.read_list(image=photo, api=bedrock(messages))["status"] == "done"
    assert messages.tried == ["anthropic.claude-opus-5-5", "anthropic.claude-opus-4-8"]
    assert messages.sent["output_config"] == {"effort": "low"}


def test_the_fallback_costs_nothing_when_the_main_model_works():
    messages = NoAccess(LIST, granted=[intake.TEXT_MODEL, intake.TEXT_FALLBACK])
    intake.read_list(text="list", api=bedrock(messages))
    assert messages.tried == [intake.TEXT_MODEL]


def test_no_model_granted_asks_the_planner_to_type_instead():
    result = intake.read_list(text="list", api=bedrock(NoAccess(LIST)))
    assert result["status"] == "failed" and "Type them in" in result["message"]


SPOKEN = GuestList.model_validate(
    {
        "guests": [
            {"name": "Dadi", "household": "Sharma", "wheelchair": True},
            {"name": "Vikram Chopra", "household": "Chopra"},
        ],
        "knows": [
            {"a": "Dadi", "b": "Meera Shah", "kind": "close"},
            {"a": "Vikram Chopra", "b": "Rohan Gill", "kind": "avoid"},
            {"a": "Dadi", "b": "Meera", "kind": "knows"},
        ],
        "rules": [
            {"a": "Dadi", "b": "Meera Shah", "kind": "together"},
            {"a": "Vikram  Chopra", "b": "rohan gill", "kind": "apart"},
            {"a": "Vikram Chopra", "b": "Meera", "kind": "apart"},
            {"a": "Dadi", "b": "Dadi", "kind": "together"},
        ],
        "unsure": ["What is Dadi's name?", "Which Meera: Meera Shah or Meera Iyer?"],
    }
)


def test_sentences_become_guests_rules_and_links_to_existing_guests():
    api, messages = fake(SPOKEN)
    known = ["Meera Shah", "Rohan Gill", "Meera", "Meera"]
    result = intake.read_list(text="Dadi needs a wheelchair...", api=api, known=known)
    assert result["rules"] == [
        {"a": "Dadi", "b": "Meera Shah", "kind": "together"},
        {"a": "Vikram Chopra", "b": "Rohan Gill", "kind": "apart"},
    ]
    # A firm rule replaces the softer link for the same pair; the ambiguous "Meera" is dropped.
    assert result["knows"] == []
    assert "Which Meera" in result["unsure"][1]
    sent = [block["text"] for block in messages.sent["messages"][0]["content"]]
    assert "Already on the event:\nMeera Shah\nRohan Gill\nMeera\nMeera" in sent


def test_soft_links_survive_when_there_is_no_rule():
    found = GuestList.model_validate(
        {
            "guests": [{"name": "Ravi"}, {"name": "Sunil"}],
            "knows": [{"a": "Ravi", "b": "Sunil", "kind": "avoid"}],
        }
    )
    api, _ = fake(found)
    result = intake.read_list(text="Ravi and Sunil had a fight", api=api)
    assert result["knows"] == [{"a": "Ravi", "b": "Sunil", "kind": "avoid"}]
    assert result["rules"] == []


@pytest.mark.parametrize("known", ["Meera", ["x" * 101], [""], [3], ["a"] * 1001])
def test_bad_known_names_never_reach_bedrock(known, monkeypatch):
    monkeypatch.setattr(intake, "client", lambda: pytest.fail("called Bedrock"))
    with pytest.raises(ValueError):
        intake.read_list(text="Ravi", known=known)


def test_the_stored_request_passes_known_names_through(monkeypatch):
    api, messages = fake(SPOKEN)
    monkeypatch.setattr(intake, "client", lambda: api)
    request = {"text": "Dadi", "known": ["Meera Shah"]}
    s3 = FakeS3({"imports/r/request.json": json.dumps(request)})
    intake.handler({"key": "imports/r"}, s3=s3)
    assert "Meera Shah" in messages.sent["messages"][0]["content"][1]["text"]


def test_namesake_arrival_never_inherits_a_rule_or_wish():
    found = GuestList.model_validate(
        {
            "guests": [{"name": "Meera Shah", "wheelchair": True}, {"name": "Dadi"}],
            "rules": [{"a": "Dadi", "b": "Meera Shah", "kind": "together"}],
            "knows": [{"a": "Meera Shah", "b": "Ravi"}, {"a": "Dadi", "b": "Ravi"}],
        }
    )
    result = intake.tidy(found, [" MEERA  shah ", "Ravi"])
    assert len(result["guests"]) == 2 and result["guests"][0]["wheelchair"]
    assert result["rules"] == []
    assert result["knows"] == [{"a": "Dadi", "b": "Ravi", "kind": "knows"}]
    assert "Meera Shah" in result["unsure"][-1]
