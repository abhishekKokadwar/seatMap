"""Benchmark SeatMap against a simple planner on synthetic weddings.

    python -m scripts.benchmark docs/benchmarks --sizes 400 1000 2000 --budget 20

Writes results.json, results.md and, when matplotlib is installed, two charts.
"""

import argparse
import json
import time
from pathlib import Path

from seating.check import score, violations
from seating.generate import wedding
from seating.greedy import greedy
from seating.model import solve

ROWS = [
    ("alone", "Guests with nobody they know"),
    ("household_splits", "Extra tables used by families"),
    ("close_apart", "Close pairs split"),
    ("knows_apart", "Acquaintance pairs split"),
    ("warm_missed", "Warm-table wishes missed"),
    ("total", "Weighted penalty (lower is better)"),
]


def run(sizes: list[int], budget: float, seed: int) -> list[dict]:
    out = []
    for n in sizes:
        event = wedding(n, seed)
        started = time.perf_counter()
        simple = greedy(event, social=False)
        simple_seconds = time.perf_counter() - started
        started = time.perf_counter()
        result = solve(event, time_limit=budget)
        seconds = time.perf_counter() - started
        out.append(
            {
                "guests": n,
                "tables": len(event.tables),
                "relations": len(event.relations),
                "budget_seconds": budget,
                "seatmap": {
                    "status": result.status,
                    "seconds": round(seconds, 2),
                    "hard_rule_violations": len(violations(event, result.assignment)),
                    "bound": result.bound,
                    **score(event, result.assignment),
                },
                "simple_planner": None
                if simple is None
                else {
                    "seconds": round(simple_seconds, 3),
                    "hard_rule_violations": len(violations(event, simple)),
                    **score(event, simple),
                },
            }
        )
        print(json.dumps(out[-1]), flush=True)
    return out


def markdown(results: list[dict]) -> str:
    lines = []
    for r in results:
        s, b = r["seatmap"], r["simple_planner"]
        lines += [
            f"### {r['guests']} guests, {r['tables']} tables, {r['relations']} relationships",
            "",
            "| | Simple planner | SeatMap |",
            "|---|---|---|",
        ]
        for key, label in ROWS:
            lines.append(
                f"| {label} | {'could not seat everyone' if b is None else b[key]} | {s[key]} |"
            )
        none = b is None
        hard = "-" if none else b["hard_rule_violations"]
        simple_time = "-" if none else f"{b['seconds']} s"
        lines.append(f"| Hard rule violations | {hard} | {s['hard_rule_violations']} |")
        lines.append(f"| Time | {simple_time} | {s['seconds']} s |")
        lines.append("")
    return "\n".join(lines)


def charts(results: list[dict], out: Path) -> None:
    try:
        import matplotlib

        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
    except ImportError:
        print("matplotlib not installed: skipping charts")
        return
    sizes = [str(r["guests"]) for r in results]
    for key, label, name in (
        ("alone", "Guests with nobody they know", "alone.png"),
        ("total", "Weighted penalty", "penalty.png"),
    ):
        simple = [r["simple_planner"][key] if r["simple_planner"] else 0 for r in results]
        ours = [r["seatmap"][key] for r in results]
        fig, ax = plt.subplots(figsize=(6, 3.6), dpi=150)
        xs = range(len(sizes))
        ax.bar([x - 0.2 for x in xs], simple, 0.4, label="Simple planner", color="#b9b2a6")
        for x, r in zip(xs, results, strict=True):
            if r["simple_planner"] is None:
                ax.annotate("failed", (x - 0.2, 0), ha="center", va="bottom", fontsize=8)
        ax.bar([x + 0.2 for x in xs], ours, 0.4, label="SeatMap", color="#1f7a5c")
        ax.set_xticks(list(xs), [f"{s} guests" for s in sizes])
        ax.set_title(label + " (lower is better)")
        ax.spines[["top", "right"]].set_visible(False)
        ax.legend(frameon=False)
        fig.tight_layout()
        fig.savefig(out / name)
        plt.close(fig)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("out")
    parser.add_argument("--sizes", type=int, nargs="+", default=[400, 1000, 2000])
    parser.add_argument("--budget", type=float, default=20)
    parser.add_argument("--seed", type=int, default=0)
    args = parser.parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    results = run(args.sizes, args.budget, args.seed)
    (out / "results.json").write_text(json.dumps(results, indent=2) + "\n")
    (out / "results.md").write_text(markdown(results) + "\n")
    charts(results, out)


if __name__ == "__main__":
    main()
