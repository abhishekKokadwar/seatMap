"""Read a guest list from a photo or pasted text with Claude on Amazon Bedrock.

The planner always reviews the result before anything is added, so Claude only proposes:
it never changes an event itself.
"""

import os
from typing import Literal

import anthropic
from pydantic import BaseModel, Field

MODEL = os.environ.get("BEDROCK_MODEL", "anthropic.claude-opus-5-5")
FALLBACK_MODEL = os.environ.get("BEDROCK_FALLBACK_MODEL", "anthropic.claude-opus-4-8")
REGION = os.environ.get("BEDROCK_REGION", os.environ.get("AWS_REGION", "us-east-1"))
MAX_TEXT = 40_000
MAX_IMAGE_CHARS = 200_000  # base64; the browser shrinks photos well below this
IMAGE_TYPES = ("image/jpeg", "image/png", "image/webp")
MAX_GUESTS = 1000

PROMPT = """This is a wedding guest list, as a photo of a handwritten or printed list, a \
screenshot, or text pasted from a chat or spreadsheet. List every guest who will attend.

- One entry per person, even for identical names. Keep their needs separate.
- "Sharma family (4)" with no names becomes "Sharma 1" to "Sharma 4".
- household: the family or group they arrive with, usually the surname or the line they share; \
"" when unknown.
- Needs only when the list says so: wheelchair (uses a wheelchair), needs_accessible (step-free \
or near the exit, walking difficulty), needs_draught_free (elderly or unwell, away from doors \
or AC), needs_warm (must be warm), prefers_warm (would like warmth).
- knows: pairs of guests from different households that the list groups together, such as \
"college friends: Ravi, Sunil, Kiran". Use the exact names you wrote.
- unsure: short notes on anything you could not read or decide, in plain English.
Leave out crossed-out names. Never invent guests."""


class Guest(BaseModel):
    name: str = Field(max_length=100)
    household: str = Field(default="", max_length=100)
    wheelchair: bool = False
    needs_accessible: bool = False
    needs_draught_free: bool = False
    needs_warm: bool = False
    prefers_warm: bool = False


class Pair(BaseModel):
    a: str
    b: str
    kind: Literal["close", "knows"] = "knows"


class GuestList(BaseModel):
    guests: list[Guest]
    knows: list[Pair] = []
    unsure: list[str] = []


def client():
    """Bedrock with a client-side fallback if the main model declines."""
    return anthropic.AnthropicBedrockMantle(
        aws_region=REGION,
        # One request within the 120s Lambda window. The SDK default estimates
        # time from max_tokens and rejects large output budgets before sending.
        timeout=100.0,
        max_retries=0,
        middleware=[anthropic.BetaRefusalFallbackMiddleware([{"model": FALLBACK_MODEL}])],
    )


def content(text: str | None, image: dict | None) -> list[dict]:
    """The user message, after checking what the browser sent."""
    if bool(text) == bool(image):
        raise ValueError("send either text or one image")
    if text is not None:
        if not isinstance(text, str) or len(text) > MAX_TEXT:
            raise ValueError(f"text must be at most {MAX_TEXT} characters")
        return [{"type": "text", "text": PROMPT}, {"type": "text", "text": text}]
    if not isinstance(image, dict) or image.get("media_type") not in IMAGE_TYPES:
        raise ValueError("the photo must be JPEG, PNG or WebP")
    data = image.get("data")
    if not isinstance(data, str) or not data or len(data) > MAX_IMAGE_CHARS:
        raise ValueError("the photo is too large; try a smaller one")
    return [
        {
            "type": "image",
            "source": {"type": "base64", "media_type": image["media_type"], "data": data},
        },
        {"type": "text", "text": PROMPT},
    ]


def tidy(found: GuestList) -> dict:
    """Names are display labels. Never infer identity or merge accessibility needs."""
    guests = []
    names: dict[str, str] = {}
    ambiguous = set()
    for g in found.guests:
        name = " ".join(g.name.split())
        if not name:
            continue
        if len(guests) >= MAX_GUESTS:
            raise ValueError("Split the list into smaller groups before importing.")
        key = name.casefold()
        if key in names:
            ambiguous.add(key)
        names[key] = name
        guests.append(g.model_dump() | {"name": name, "household": g.household.strip()})
    for key in ambiguous:
        del names[key]
    warnings = ["Repeated names kept separately. Review each person's needs."] if ambiguous else []
    knows, pairs = [], set()
    for p in found.knows:
        a, b = (
            names.get(" ".join(p.a.split()).casefold()),
            names.get(" ".join(p.b.split()).casefold()),
        )
        if a and b and a != b and frozenset((a, b)) not in pairs:
            pairs.add(frozenset((a, b)))
            knows.append({"a": a, "b": b, "kind": p.kind})
    return {
        "guests": guests,
        "knows": knows,
        "unsure": warnings + [u for u in found.unsure if u.strip()][:10],
    }


def read_list(text: str | None = None, image: dict | None = None, api=None) -> dict:
    message = content(text, image)
    api = api or client()
    with anthropic.BetaFallbackState():
        reply = api.beta.messages.parse(
            model=MODEL,
            max_tokens=32000,
            output_config={"effort": "low"},
            messages=[{"role": "user", "content": message}],
            output_format=GuestList,
        )
    if reply.stop_reason == "refusal":
        return {"status": "failed", "message": "This list could not be read. Try typing it in."}
    if reply.stop_reason == "max_tokens" or reply.parsed_output is None:
        return {"status": "failed", "message": "The list is too long to read at once. Split it."}
    return {"status": "done", **tidy(reply.parsed_output)}


def handler(event: dict, context=None) -> dict:
    """Step Functions task: {text} or {image: {media_type, data}} -> proposed guests."""
    try:
        return read_list(event.get("text"), event.get("image"))
    except ValueError as exc:
        return {"status": "failed", "message": str(exc)}
