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


@dataclass(frozen=True)
class Event:
    guests: list[Guest]
    tables: list[Table]
    together: list[tuple[str, str]] = field(default_factory=list)
    apart: list[tuple[str, str]] = field(default_factory=list)
    locks: dict[str, str] = field(default_factory=dict)  # guest id -> table id


@dataclass(frozen=True)
class Result:
    status: str  # optimal | feasible | infeasible | unknown
    assignment: dict[str, str] = field(default_factory=dict)
    penalty: int | None = None
    messages: list[str] = field(default_factory=list)
    moves: int | None = None
    minimum_moves_proven: bool = False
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
    referenced = {g for pair in [*event.together, *event.apart] for g in pair} | set(event.locks)
    if unknown := referenced - set(guest_ids):
        raise ValueError(f"rules refer to unknown guests: {sorted(unknown)}")
    if unknown := set(event.locks.values()) - set(table_ids):
        raise ValueError(f"locks refer to unknown tables: {sorted(unknown)}")
