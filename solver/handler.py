"""AWS Lambda entry point: event JSON in, seating JSON out."""

from api.seatmap_core.budget import DEFAULT_TIME_LIMIT, request_seconds
from api.seatmap_core.input import parse_event
from seating.check import violations
from seating.domain import Event
from seating.model import solve
from seating.repair import repair


def parse(payload: dict) -> tuple[Event, float]:
    event = parse_event(payload)
    return event, request_seconds(payload.get("time_limit", DEFAULT_TIME_LIMIT))


def handler(payload: dict, context=None) -> dict:
    try:
        event, limit = parse(payload)
        result = (
            repair(event, payload["previous"], limit)
            if "previous" in payload
            else solve(event, limit)
        )
    except ValueError as e:
        return {"status": "invalid", "assignment": {}, "penalty": None, "messages": [str(e)]}

    if broken := violations(event, result.assignment) if result.assignment else []:
        # The solver promised a valid seating; never hand back one that is not.
        raise RuntimeError(f"solver returned an invalid seating: {broken[:5]}")
    response = {
        "status": result.status,
        "assignment": result.assignment,
        "penalty": result.penalty,
        "messages": result.messages,
    }
    if result.moves is not None:
        response.update(moves=result.moves, minimum_moves_proven=result.minimum_moves_proven)
    return response
