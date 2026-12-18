"""AWS Lambda entry point: event JSON in, seating JSON out."""

from api.seatmap_core.input import parse_event
from seating.check import violations
from seating.domain import Event
from seating.model import solve
from seating.repair import repair

MAX_TIME_LIMIT = 60.0  # keep below the function timeout in template.yml


def parse(payload: dict) -> tuple[Event, float]:
    try:
        event = parse_event(payload)
        limit = float(payload.get("time_limit", 20))
    except (KeyError, TypeError) as e:
        raise ValueError(f"malformed input: {e}") from e
    return event, min(max(limit, 1.0), MAX_TIME_LIMIT)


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
