"""Decode the domain portion of a solver request or saved planner event."""

from dataclasses import fields

from .domain import Event, Guest, Table


def records(payload, key, cls):
    rows = payload.get(key)
    if not isinstance(rows, list):
        raise ValueError(f"malformed input: {key} must be a list")
    allowed = {f.name for f in fields(cls)}
    result = []
    for i, row in enumerate(rows):
        if not isinstance(row, dict):
            raise ValueError(f"{key}[{i}] must be an object")
        if unknown := set(row) - allowed:
            raise ValueError(f"unknown {cls.__name__.lower()} fields: {sorted(unknown)}")
        try:
            result.append(cls(**row))
        except TypeError as exc:
            raise ValueError(f"{key}[{i}]: {exc}") from exc
    return result


def pairs(payload, key):
    rows = payload.get(key, [])
    if not isinstance(rows, list) or not all(
        isinstance(pair, (tuple, list))
        and len(pair) == 2
        and all(isinstance(g, str) and g.strip() for g in pair)
        for pair in rows
    ):
        raise ValueError(f"{key} must contain pairs of guest IDs")
    return [tuple(pair) for pair in rows]


def parse_event(payload: dict) -> Event:
    if not isinstance(payload, dict):
        raise ValueError("malformed input: event must be an object")
    locks = payload.get("locks", {})
    if not isinstance(locks, dict) or not all(
        isinstance(x, str) and x.strip() for pair in locks.items() for x in pair
    ):
        raise ValueError("locks must map guest IDs to table IDs")
    return Event(
        records(payload, "guests", Guest),
        records(payload, "tables", Table),
        pairs(payload, "together"),
        pairs(payload, "apart"),
        locks,
    )
