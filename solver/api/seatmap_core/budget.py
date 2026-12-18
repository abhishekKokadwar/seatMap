"""Shared wall-clock search budget for API and Lambda requests."""

import math

DEFAULT_TIME_LIMIT = 10
MAX_TIME_LIMIT = 20


def request_seconds(value: object) -> float:
    if isinstance(value, bool) or not isinstance(value, int | float):
        raise ValueError("time_limit must be a number of seconds")
    if isinstance(value, float) and not math.isfinite(value):
        raise ValueError("time_limit must be finite")
    return min(max(value, 1), MAX_TIME_LIMIT)
