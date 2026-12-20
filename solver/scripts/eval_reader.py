"""Score the guest-list reader on hard cases, one or more models side by side.

    python -m scripts.eval_reader                                  # the text model and Opus 5.5
    python -m scripts.eval_reader --models anthropic.claude-haiku-5-5
    python -m scripts.eval_reader --dry-run                        # no AWS, checks the harness

Calls Claude on Amazon Bedrock with your local AWS login, so each real run costs money:
about $0.05 for all cases on Haiku 5.5 and about $2 on Opus 5.5 (list prices). Cases live in
intake/eval_cases.json; add your own, including real messy lists from the family.
"""

import argparse
import json
import random
import time
from pathlib import Path
from types import SimpleNamespace

import intake

CASES = Path(__file__).resolve().parent.parent / "intake" / "eval_cases.json"
# USD per million tokens (input, output), Anthropic list prices; Bedrock bills separately.
PRICES = {
    "anthropic.claude-opus-5-5": (4.0, 20.0),
    "anthropic.claude-haiku-5-5": (0.10, 0.50),
    "anthropic.claude-opus-4-8": (5.0, 25.0),
    "anthropic.claude-haiku-4-5": (1.0, 5.0),
}
NEEDS = ("wheelchair", "needs_accessible", "needs_draught_free", "needs_warm", "prefers_warm")
FIRST = ["Asha", "Ravi", "Kamla", "Raj", "Sunita", "Vikram", "Meera", "Arjun", "Pooja", "Imran"]
LAST = ["Sharma", "Iyer", "Gill", "Mehta", "Rao", "Nair", "Khan", "Das", "Joshi", "Sen"]


def norm(name: str) -> str:
    return " ".join(name.split()).casefold()


def long_list(n: int) -> tuple[str, list[dict]]:
    rng = random.Random(n)
    guests, seen = [], set()
    while len(guests) < n:
        first, last = rng.choice(FIRST), rng.choice(LAST)
        name = f"{first} {last} {len(guests) + 1}"
        if name not in seen:
            seen.add(name)
            guests.append({"name": name, "household": last})
    return "\n".join(f"{g['name']}, {g['household']}" for g in guests), guests


def f1(expected: set, found: set) -> float:
    if not expected and not found:
        return 1.0
    hits = len(expected & found)
    if not hits:
        return 0.0
    precision, recall = hits / len(found), hits / len(expected)
    return 2 * precision * recall / (precision + recall)


def pairs(items) -> set:
    return {(frozenset((norm(a), norm(b))), kind) for a, b, kind in items}


def grade(case: dict, found: dict) -> dict:
    """Scores from 0 to 1 for each thing the case checks; missing checks are left out."""
    names = {norm(g["name"]): g for g in found.get("guests", [])}
    marks = {}
    if "guests" in case:
        expected = {norm(g["name"]): g for g in case["guests"]}
        marks["guests"] = f1(set(expected), set(names))
        checks = [
            bool(names[n].get(k)) == bool(want.get(k))
            for n, want in expected.items()
            if n in names
            for k in NEEDS
        ]
        if checks:
            marks["needs"] = sum(checks) / len(checks)
        families = [
            norm(names[n]["household"]) == norm(want["household"])
            for n, want in expected.items()
            if n in names and "household" in want
        ]
        if families:
            marks["families"] = sum(families) / len(families)
    if "count" in case:
        marks["count"] = 1.0 if len(names) == case["count"] else 0.0
    if "absent" in case:
        marks["left out"] = float(not any(norm(a) in names for a in case["absent"]))
    if "rules" in case:
        got = [(r["a"], r["b"], r["kind"]) for r in found.get("rules", [])]
        marks["rules"] = f1(pairs(case["rules"]), pairs(got))
    if "knows" in case:
        got = [(p["a"], p["b"], p["kind"]) for p in found.get("knows", [])]
        marks["wishes"] = f1(pairs(case["knows"]), pairs(got))
    if "unsure_mentions" in case:
        notes = " ".join(found.get("unsure", [])).casefold()
        marks["asks"] = float(all(w.casefold() in notes for w in case["unsure_mentions"]))
    return marks


def fake_api(case: dict):
    """A perfect reader, for --dry-run: checks the harness without calling Bedrock."""
    guests = case.get("guests") or [{"name": f"Guest {i}"} for i in range(case.get("count", 0))]
    output = intake.GuestList.model_validate(
        {
            "guests": guests,
            "rules": [{"a": a, "b": b, "kind": k} for a, b, k in case.get("rules", [])],
            "knows": [{"a": a, "b": b, "kind": k} for a, b, k in case.get("knows", [])],
            "unsure": [" ".join(case.get("unsure_mentions", []))],
        }
    )
    reply = SimpleNamespace(
        stop_reason="end_turn",
        parsed_output=output,
        usage=SimpleNamespace(input_tokens=0, output_tokens=0),
    )
    return SimpleNamespace(beta=SimpleNamespace(messages=SimpleNamespace(parse=lambda **_: reply)))


def expand(case: dict) -> dict:
    if "long" not in case:
        return case
    text, guests = long_list(case["long"])
    return {**case, "text": text, "guests": guests}


def run_case(api, model: str, case: dict) -> dict:
    known = case.get("known", [])
    started = time.monotonic()
    reply = intake.ask(api, model, intake.content(case["text"], None, known))
    seconds = time.monotonic() - started
    found = intake.tidy(reply.parsed_output, known) if reply.parsed_output else {}
    usage = getattr(reply, "usage", None)
    tokens = (getattr(usage, "input_tokens", 0), getattr(usage, "output_tokens", 0))
    price = PRICES.get(model, (0, 0))
    cost = (tokens[0] * price[0] + tokens[1] * price[1]) / 1e6
    marks = grade(case, found) if reply.stop_reason not in ("refusal", "max_tokens") else {}
    score = sum(marks.values()) / len(marks) if marks else 0.0
    return {"case": case["id"], "score": score, "marks": marks, "seconds": seconds, "cost": cost}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--models", nargs="+", default=[intake.TEXT_MODEL, intake.PHOTO_MODEL])
    parser.add_argument("--only", nargs="*", help="case ids to run")
    parser.add_argument("--dry-run", action="store_true", help="fake perfect reader, no AWS")
    args = parser.parse_args()

    cases = [
        c
        for c in json.loads(CASES.read_text(encoding="utf-8"))
        if not args.only or c["id"] in args.only
    ]
    results = {}
    for model in args.models:
        rows = []
        for case in map(expand, cases):
            api = fake_api(case) if args.dry_run else intake.client()
            try:
                rows.append(run_case(api, model, case))
            except Exception as error:  # one failing case should not hide the rest
                rows.append(
                    {
                        "case": case["id"],
                        "score": 0.0,
                        "marks": {},
                        "seconds": 0,
                        "cost": 0,
                        "error": str(error),
                    }
                )
        results[model] = rows

    print(
        f"\n{'case':34}"
        + "".join(f"{m.removeprefix('anthropic.claude-'):>14}" for m in args.models)
    )
    for i, case in enumerate(cases):
        print(f"{case['id']:34}" + "".join(f"{results[m][i]['score']:>14.2f}" for m in args.models))
        for m in args.models:
            row = results[m][i]
            weak = {k: round(v, 2) for k, v in row["marks"].items() if v < 1}
            if weak or "error" in row:
                print(f"    {m.removeprefix('anthropic.claude-')}: {row.get('error') or weak}")
    print()
    for m in args.models:
        rows = results[m]
        mean = sum(r["score"] for r in rows) / len(rows)
        cost = sum(r["cost"] for r in rows)
        secs = sum(r["seconds"] for r in rows) / len(rows)
        print(f"{m}: score {mean:.2f}, about ${cost:.3f} in total, {secs:.1f} s per case")


if __name__ == "__main__":
    main()
