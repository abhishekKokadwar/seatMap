"""AWS Lambda entry point: event JSON in, seating JSON out."""

from time import perf_counter

from api.seatmap_core.budget import DEFAULT_TIME_LIMIT, request_seconds
from api.seatmap_core.input import parse_event
from seating.check import score, violations
from seating.domain import Event
from seating.greedy import greedy
from seating.model import solve
from seating.repair import repair

MAX_SEED = 1000


def parse(payload: dict) -> tuple[Event, float, int]:
    event = parse_event(payload)
    seed = payload.get("seed", 0)
    if type(seed) is not int or not 0 <= seed <= MAX_SEED:
        raise ValueError(f"seed must be a whole number from 0 to {MAX_SEED}")
    return event, request_seconds(payload.get("time_limit", DEFAULT_TIME_LIMIT)), seed


def handler(payload: dict, context=None) -> dict:
    try:
        event, limit, seed = parse(payload)
        started = perf_counter()
        result = (
            repair(event, payload["previous"], limit)
            if "previous" in payload
            else solve(event, limit, seed)
        )
        solve_seconds = perf_counter() - started
    except ValueError as e:
        return {"status": "invalid", "assignment": {}, "penalty": None, "messages": [str(e)]}

    broken = []
    if result.status in ("feasible", "optimal") or result.assignment:
        broken = violations(event, result.assignment)
        if broken:
            raise RuntimeError(f"solver returned an invalid seating: {broken[:5]}")
    response = {
        "status": result.status,
        "assignment": result.assignment,
        "penalty": result.penalty,
        "messages": result.messages,
    }
    if result.assignment:
        breakdown = score(event, result.assignment)  # recomputed independently of the solver
        if result.bound is not None:
            breakdown.update(bound=result.bound, proven_gap=breakdown["total"] - result.bound)
        response["score"] = breakdown
        # What a simple planner (households in order, first table with room) would score.
        simple = greedy(event, social=False)
        if simple is not None and not violations(event, simple):
            response["baseline"] = score(event, simple)
    if result.conflicts:
        response.update(conflicts=result.conflicts, fixes=result.fixes)
    if result.moves is not None:
        response.update(moves=result.moves, minimum_moves_proven=result.minimum_moves_proven)
        if result.assignment:
            response.update(solve_seconds=solve_seconds, hard_rule_violations=len(broken))
    return response
