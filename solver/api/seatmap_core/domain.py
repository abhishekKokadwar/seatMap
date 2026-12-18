"""Domain types and input validation. No solver dependency."""

from dataclasses import dataclass, field


@dataclass(frozen=True)
class Guest:
    id: str
    name: str = ""
    household: str = ""
    wheelchair: bool = False
    needs_warm: bool = False
    needs_draught_free: bool = False
    needs_accessible: bool = False
    prefers_warm: bool = False


@dataclass(frozen=True)
class Table:
    id: str
    seats: int  # ordinary places only
    wheelchair_spaces: int = 0
    warm: bool = False
    draughty: bool = False
    accessible: bool = True


RELATION_KINDS = ("close", "knows", "avoid")
MAX_WEIGHT = 1000


@dataclass(frozen=True)
class Weights:
    """Points per missed preference. Higher means it matters more."""

    warm: int = 1  # S1: a guest who prefers warmth sits elsewhere
    household: int = 4  # S2: each extra table a household uses
    alone: int = 10  # S3: a guest with nobody they know at their table
    avoid: int = 5  # S4: a soft "avoid" pair shares a table
    close: int = 3  # S5: a "close" pair sits apart
    knows: int = 1  # S6: a "knows" pair sits apart


@dataclass(frozen=True)
class Event:
    guests: list[Guest]
    tables: list[Table]
    together: list[tuple[str, str]] = field(default_factory=list)
    apart: list[tuple[str, str]] = field(default_factory=list)
    locks: dict[str, str] = field(default_factory=dict)  # guest id -> table id
    relations: list[tuple[str, str, str]] = field(default_factory=list)  # (a, b, kind)
    weights: Weights = field(default_factory=Weights)


@dataclass(frozen=True)
class Result:
    status: str  # optimal | feasible | infeasible | unknown
    assignment: dict[str, str] = field(default_factory=dict)
    penalty: int | None = None
    messages: list[str] = field(default_factory=list)
    moves: int | None = None
    minimum_moves_proven: bool = False
    # Lowest penalty any seating could reach, proven by the solver; None when not computed.
    bound: int | None = None
    # When infeasible: the clashing rules and verified fixes, each {"rule": id, "text": sentence}.
    conflicts: list[dict] = field(default_factory=list)
    fixes: list[dict] = field(default_factory=list)
    # One ID per selected CP-SAT variable, before indexing the assignment by guest.
    selected_guest_ids: tuple[str, ...] = ()


def eligible(guest: Guest, table: Table, locks: dict[str, str]) -> bool:
    """H4-H7: may this guest sit at this table at all?"""
    return (
        (not guest.needs_warm or table.warm)
        and (not guest.needs_draught_free or not table.draughty)
        and (not guest.needs_accessible or table.accessible)
        and (not guest.wheelchair or table.wheelchair_spaces > 0)
        and locks.get(guest.id, table.id) == table.id
    )


def validate(event: Event) -> None:
    """Reject input that would otherwise be silently wrong."""
    for group, records in (("guests", event.guests), ("tables", event.tables)):
        for i, record in enumerate(records):
            for key, value in vars(record).items():
                path = f"{group}[{i}].{key}"
                if key == "id":
                    if not isinstance(value, str) or not value.strip():
                        raise ValueError(f"{path} must be a nonempty string")
                elif key in ("name", "household"):
                    if not isinstance(value, str):
                        raise ValueError(f"{path} must be a string")
                elif key in ("seats", "wheelchair_spaces"):
                    if type(value) is not int or not 0 <= value < 2**63 - 1:
                        raise ValueError(f"{path} must be a nonnegative supported integer")
                elif type(value) is not bool:
                    raise ValueError(f"{path} must be a boolean")
    guest_ids = [g.id for g in event.guests]
    table_ids = [t.id for t in event.tables]
    if len(set(guest_ids)) != len(guest_ids):
        raise ValueError("duplicate guest id")
    if len(set(table_ids)) != len(table_ids):
        raise ValueError("duplicate table id")
    for i, relation in enumerate(event.relations):
        if (
            not isinstance(relation, tuple)
            or len(relation) != 3
            or relation[2] not in RELATION_KINDS
            or not all(isinstance(g, str) and g.strip() for g in relation[:2])
        ):
            raise ValueError(f"relations[{i}] must name two guests and a kind in {RELATION_KINDS}")
        if relation[0] == relation[1]:
            raise ValueError(f"relations[{i}] relates a guest to themselves")
    for key, value in vars(event.weights).items():
        if type(value) is not int or not 0 <= value <= MAX_WEIGHT:
            raise ValueError(f"weights.{key} must be an integer from 0 to {MAX_WEIGHT}")
    referenced = {g for pair in [*event.together, *event.apart] for g in pair} | set(event.locks)
    referenced |= {g for a, b, _ in event.relations for g in (a, b)}
    if unknown := referenced - set(guest_ids):
        raise ValueError(f"rules refer to unknown guests: {sorted(unknown)}")
    if unknown := set(event.locks.values()) - set(table_ids):
        raise ValueError(f"locks refer to unknown tables: {sorted(unknown)}")
