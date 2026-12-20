"""Draw the README's before/after hall: one 400-guest wedding, seated two ways.

    python -m scripts.hall_picture ../docs/readme

Both seatings are real: the simple planner's, and the best of four 10-second SeatMap runs
(different seeds), as the deployed app does with four Lambdas in parallel.
Red guests know nobody at their table; amber guests sit apart from their family.
"""

import argparse
import math
from pathlib import Path

from api.seatmap_core.check import _acquaintances
from seating.check import score, violations
from seating.generate import wedding
from seating.greedy import greedy
from seating.model import solve

INK, MUTED, PAPER = "#2B2118", "#8A7B6E", "#FBF7F2"
CALM, ALONE, SPLIT, TABLE = "#C9BBAA", "#D7263D", "#F4A300", "#EFE6DA"


def marks(event, seat):
    friends = _acquaintances(event)
    alone = {g for g, f in friends.items() if f and all(seat[x] != seat[g] for x in f)}
    homes: dict[str, dict[str, int]] = {}
    for g in event.guests:
        if g.household:
            homes.setdefault(g.household, {}).setdefault(seat[g.id], 0)
            homes[g.household][seat[g.id]] += 1
    split = set()
    for g in event.guests:
        tables = homes.get(g.household, {})
        if len(tables) > 1 and tables[seat[g.id]] < max(tables.values()):
            split.add(g.id)
    return alone, split


def panel(ax, event, seat, title, subtitle):
    alone, split = marks(event, seat)
    cols = 7
    by_table: dict[str, list[str]] = {t.id: [] for t in event.tables}
    for g in event.guests:
        by_table[seat[g.id]].append(g.id)
    for i, t in enumerate(event.tables):
        x, y = (i % cols) * 3.0, -(i // cols) * 3.0
        ax.add_patch(__import__("matplotlib").patches.Circle((x, y), 0.78, color=TABLE, zorder=1))
        people = by_table[t.id]
        for k, g in enumerate(people):
            a = 2 * math.pi * k / max(len(people), 1) + math.pi / 2
            color = ALONE if g in alone else SPLIT if g in split else CALM
            size = 46 if color != CALM else 30
            ax.scatter(
                x + 1.12 * math.cos(a),
                y + 1.12 * math.sin(a),
                s=size,
                c=color,
                zorder=3 if color != CALM else 2,
                linewidths=0,
            )
    ax.set_xlim(-1.9, (cols - 1) * 3 + 1.9)
    ax.set_ylim(-(math.ceil(len(event.tables) / cols) - 1) * 3 - 1.9, 2.9)
    ax.set_aspect("equal")
    ax.axis("off")
    ax.text(-1.6, 2.55, title, fontsize=17, fontweight="bold", color=INK, va="bottom")
    ax.text(-1.6, 1.75, subtitle, fontsize=11.5, color=MUTED, va="bottom")
    return len(alone), score(event, seat)["household_splits"]


def main() -> None:
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("out", type=Path)
    parser.add_argument("--budget", type=float, default=10.0)
    parser.add_argument("--seeds", type=int, default=4)
    args = parser.parse_args()

    event = wedding(400, 0)
    simple = greedy(event, social=False)
    runs = [solve(event, time_limit=args.budget, seed=k).assignment for k in range(args.seeds)]
    smart = min(runs, key=lambda seat: score(event, seat)["total"])
    assert not violations(event, simple) and not violations(event, smart)
    s, m = score(event, simple), score(event, smart)

    fig, axes = plt.subplots(1, 2, figsize=(16, 7.6), facecolor=PAPER)
    panel(
        axes[0],
        event,
        simple,
        "A careful spreadsheet",
        f"{s['alone']} guests know nobody at their table · {s['household_splits']} family splits",
    )
    panel(
        axes[1],
        event,
        smart,
        f"SeatMap: {args.seeds} solvers × {args.budget:g} seconds",
        f"{m['alone']} guests know nobody at their table · {m['household_splits']} family splits",
    )
    fig.text(
        0.5,
        0.035,
        "Same 400 guests, same 42 tables, same rules. Both checked: 0 rules broken.",
        ha="center",
        fontsize=12,
        color=INK,
    )
    from matplotlib.lines import Line2D

    handles = [
        Line2D([], [], marker="o", ls="", color=c, markersize=8, label=t)
        for c, t in (
            (ALONE, "knows nobody at the table"),
            (SPLIT, "away from their family"),
            (CALM, "sits with people they know"),
        )
    ]
    fig.legend(
        handles=handles,
        loc="lower center",
        bbox_to_anchor=(0.5, 0.06),
        ncol=3,
        frameon=False,
        fontsize=11,
        labelcolor=MUTED,
        handletextpad=0.3,
        columnspacing=2.2,
    )
    fig.subplots_adjust(left=0.02, right=0.98, top=0.97, bottom=0.12, wspace=0.06)
    args.out.mkdir(parents=True, exist_ok=True)
    fig.savefig(args.out / "hall.png", dpi=110, facecolor=PAPER)
    print(
        {
            "simple": {k: s[k] for k in ("alone", "household_splits")},
            "seatmap": {k: m[k] for k in ("alone", "household_splits")},
        }
    )


if __name__ == "__main__":
    main()
