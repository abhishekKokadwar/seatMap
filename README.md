# SeatMap

> **Dadi needs her wheelchair and must sit with Meera.**\
> **Vikram and Rohan haven't spoken since Diwali.**\
> **400 relatives replied in the family WhatsApp group.**\
> **The wedding is on Sunday.**

SeatMap seats them all in about ten seconds, without breaking a single rule. It makes sure nobody sits at a table of strangers. When your rules can't all be met, it tells you which ones clash and how to fix it.

**[Open the guided demo, no sign-in →](https://seatmap-tau.vercel.app/#/demo)** · [Technical report (PDF)](docs/SeatMap-report.pdf) · [CI runs](https://github.com/abhishekKokadwar/seatMap/actions/workflows/ci.yml)

**YouTube walkthrough** · [Watch the 3-minute SeatMap demo](https://youtu.be/k4ZrdilElWs)

Built on AWS: Lambda, Step Functions, Bedrock (Claude), DynamoDB, Cognito, S3, API Gateway

---

## Same wedding. Same rules. Two seatings.

![The same 400-guest wedding seated by a simple planner and by SeatMap. The simple plan has 54 guests at tables where they know nobody, shown in red; SeatMap has none.](docs/readme/hall.png)

Each dot is a guest, and each circle is a table. **Red** guests know nobody at their table. **Amber** guests sit away from their family.

On the left is what a careful person with a spreadsheet does: guests with needs first, then families in list order. On the right is SeatMap, four solvers searching for 10 seconds each, best one kept. Both seatings are real, both passed the same rule checker, and you can draw this picture yourself with `python -m scripts.hall_picture`.

---

## Why this is hard

Seating 400 guests at 42 tables can be done in **more than 10<sup>600</sup> ways**, even counting only seatings that fit the tables. That number has over 600 digits. The universe has about 10<sup>80</sup> atoms.

No one can check them all, and a plan that looks fine usually isn't:

- Aunty is alone at a table of strangers.
- The couple was split up.
- The wheelchair is at a table with no space for it.

Most seating tools let you drag names around and leave the hard part to you. SeatMap does the hard part.

---

## What it does

### 1. Say it the way you'd say it to your cousin

Type, paste or **speak**:

> *"Dadi bhi aa rahi hai, unko wheelchair chahiye, aur unko Meera ke saath hi bithana hai. Keep Vikram away from Rohan."*

Claude on Amazon Bedrock turns this into guests, a wheelchair need, one *must sit together* rule and one *keep apart* rule. Before anything is added, you review all of it.

If two guests are called Meera, it doesn't guess. It asks: *"Which Meera: Meera Shah or Meera Iyer?"*

It reads WhatsApp exports, Excel pastes, Hinglish, Devanagari, "Sharma family (4)", crossed-out names, and photos of handwritten lists.

### 2. Seat everyone, and prove it's good

An exact optimiser (OR-Tools CP-SAT) seats everyone so that:

- **Every hard rule holds:** wheelchair spaces, accessible tables, warm or draught-free seats for those who need them, *together*, *apart*, and guests locked to a table.
- **As few wishes as possible are missed:** nobody alone among strangers, families and close pairs together, people who don't get along apart.

AWS Step Functions can run **several solvers in parallel** (up to 8), each searching differently, and keeps the best seating.

The answer then goes to a **separate checker**, written apart from the optimisation model, that re-checks every rule from the raw seating. If it ever found a broken rule, the answer would be thrown away, not shown. And SeatMap says *"Proven"* only when the solver has mathematically proven that no seating meets more wishes.

### 3. When it's impossible, say why and fix it in one click

> **These rules can't all hold together:**
> Dadi must sit with Shanti. Dadi and Vikram must sit apart. Shanti and Vikram are both locked to table 3.
>
> **[ Let Dadi and Shanti sit at different tables, then seat again ]**\
> **[ Allow Dadi and Vikram at the same table, then seat again ]**\
> **[ Unlock Shanti from table 3, then seat again ]**

SeatMap names **the rules that clash**, trimmed until every rule listed is part of the clash, instead of a vague "no solution". Before it shows any fix, it re-solves the wedding with that fix to make sure it really works.

### 4. Late RSVPs without starting over

Four more guests confirm after the plan is published. The only free seats are at table 12, and one of them, Savitri, must sit with her sister Shanti, whose place is locked at a full table 3. Leaving everyone in place can't work. SeatMap moves **one** guest, Rohan, to table 12, and proves that one move is the minimum.

Ushers keep using the published plan until you review the change and publish the new version, so nobody at the door sees a half-finished seating.

![The late-RSVP preview: four arrivals, Rohan moving from T03 to T12, and version 1 still published](docs/assets/replan.png)

---

## The numbers

These come from synthetic weddings with families, friend groups and people who don't get along. Each SeatMap figure is **one** solver run of 20 seconds, and the same checker scored both planners. Four solvers for 10 seconds each, best kept, did as well or better in our runs (400 guests: 0 alone, 1–3 families split).

| Guests | Know nobody at their table | Families split | Missed wishes (weighted) | Rules broken |
|---:|:---:|:---:|:---:|:---:|
| 400 | 54 → **0** | 57 → **3** | −57% | 0 |
| 1,000 | 136 → **0** | 144 → **6** | −54% | 0 |
| 2,000 | 293 → **5** | 298 → **22** | −54% | 0 |

*Simple planner → SeatMap.* Run `python -m scripts.benchmark` to reproduce them. The full tables and charts are in [docs/benchmarks](docs/benchmarks/results.md).

**Measured in CI** ([run 50494077831](https://github.com/abhishekKokadwar/seatMap/actions/runs/50494077831), [raw data](docs/benchmarks/repair-ci.json)), solver time only, without network or AWS orchestration:

| Operation | Seated | Rules broken | Solver time |
|---|---:|---:|---:|
| First seating of the sample wedding | 396 / 396 | 0 | 10.0 s |
| Late RSVP, four arrivals | 400 / 400 | 0 | 0.58 s, one move, proven minimum |

**Cost of seating one wedding:** one solver Lambda at 3 GB for 10 seconds is about 29 GB-seconds, roughly **$0.0005**; four in parallel is about **$0.002**. Add about ten Step Functions state transitions, roughly **$0.0003** (US list prices; Mumbai's can differ slightly). Even with four solvers that's **about ₹0.2**. Lambda's free tier of 400,000 GB-seconds a month alone covers over 3,000 four-solver weddings. Reading a typed list with Claude Haiku adds a fraction of a cent. **Under one rupee per wedding, with room to spare.**

---

## How it's built on AWS

```mermaid
flowchart LR
    U([Planner in the browser<br/>React on Vercel]) -->|sign in| C[Amazon Cognito]
    U -->|HTTPS| G[API Gateway<br/>HTTP API]
    G --> A[Lambda<br/>API]
    A <--> D[(DynamoDB<br/>events and plans)]
    A -->|start| SF{{Step Functions}}
    SF -->|Map: 1 to 8 seeds in parallel| S1[Lambda solver<br/>CP-SAT + checker]
    SF --> S2[Lambda solver]
    SF --> S3[Lambda solver]
    SF --> S4[Lambda solver]
    S1 & S2 & S3 & S4 --> P[Pick the best,<br/>save it]
    P --> D
    A -->|list or photo| B[(S3<br/>private, deleted once read)]
    B --> R[Lambda reader]
    R <-->|Claude Opus / Haiku| BR[Amazon Bedrock]
```

| Service | Why it's there |
|---|---|
| **Step Functions** | Runs several solvers side by side (`PortfolioSize`, 1 to 8) and keeps the best seating. It retries if AWS has a hiccup, and explains instead of saving when the rules can't be met. |
| **Lambda** | Solving is short, heavy work: 3 GB for about 10 seconds, then nothing. You pay only while it thinks. Each solver re-checks its own answer before returning it. |
| **Bedrock (Claude)** | **Opus 5.5** reads handwriting in photos. **Haiku 5.5** reads typed and spoken lists for a fraction of a cent. If an account hasn't been given access to those models yet, it falls back to Opus 4.8 and Haiku 4.5. |
| **S3** | Guest lists and photos are private and encrypted, reachable only over TLS, and **deleted as soon as they're read** (a one-day expiry catches anything left over). Step Functions sees only a key, so no guest name stays in its 90-day history. |
| **DynamoDB** | Each planner's events, with revision checks so two family members editing at once don't overwrite each other. A daily allowance stops a stuck tab from burning Bedrock credit. |
| **Cognito** | Each planner sees only their own weddings. |

Everything is one SAM template: [`solver/template.yml`](solver/template.yml).

<details>
<summary>See a real execution of the seating workflow</summary>

![AWS Step Functions execution through Solve seating, Pick best, Seating found and Save plan](docs/assets/aws-workflow.png)

An impossible wedding also finishes successfully, through **Explain why not**, without saving a plan.

</details>

---

## Try it in two minutes

1. **No sign-in:** open the [guided demo](https://seatmap-tau.vercel.app/#/demo). It replays a real 396-guest solve and late RSVP, step by step.
2. **Plan your own:** sign in, press **Try the sample wedding**, then **Generate seating**.
3. **Talk to it:** on the Guests step, open **Paste or upload a list**, press **Speak the list** and say a sentence like the one above.
4. **Try to break it:** make two guests sit together, then lock them to different tables. SeatMap tells you exactly which rules clash, and offers fixes it has already proven work. Or add more wheelchair users than the hall has spaces, and it tells you how many spaces are missing.

To replay the whole story yourself, import [396 guests](docs/01-guests-396.csv), then [four late arrivals](docs/02-late-rsvp-4.csv), then [one wheelchair request](docs/03-wheelchair-request-1.csv). The [developer guide](docs/development.md#reproduce-the-wedding) covers the table sizes and rules a CSV can't hold.

If you find a wedding it gets wrong, we'd love to see it.

---

## Built to be trusted

- **1,018 solver tests**, including about 300 random and deliberately broken weddings: tangled rules, blank names, Devanagari, NaN, duplicates. Every fix SeatMap offered was re-solved to prove it works. Plus 137 frontend tests and 36 browser tests, one of which drives the 396-guest sample wedding against the real solver.
- **Brute-force cross-checks:** on 300 random small weddings, every possible seating is tried. The solver's answer and its proof match the true best every time.
- **The rule checker is written separately from the optimisation model**, so a bug in one can't hide a bug in the other.
- **A quality check for the list reader:** 20 hard cases (WhatsApp, Hinglish, Excel, plus-ones, a 120-name list) score each Claude model. Run it with `python -m scripts.eval_reader`.

### Limits, honestly

- For weddings of hundreds of guests, ten seconds finds a very good seating, but not a proof that it's the best. Those plans show their scores without "Proven". The proof appears on smaller events, and on late-RSVP changes, where SeatMap proves the fewest moves.
- Clashes caused by rules (together, apart, locks, needs) come with one-click fixes. A plain shortage, like more wheelchair users than the hall has spaces, gets a clear message ("17 guests need a wheelchair space; the venue has 8") but no button, because the fix is a change to the venue.
- In a nearly full hall, SeatMap keeps fewer families at one table than a simple planner, because it puts nobody-alone and close pairs first. On our 396-guest sample (400 seats), it leaves 0–2 guests alone where a simple planner leaves 9, but splits more families (37–39 against 28). Raising the family weight changes that trade.
- SeatMap seats guests at tables. It doesn't choose chairs within a table.
- Reading a list is a suggestion, never an action. You review every guest and rule before it's added.

---

## For developers

Setup, code layout, the API and deploy steps are in the [developer guide](docs/development.md). The step-by-step deploy is in [docs/DEPLOY-CHECKLIST.md](docs/DEPLOY-CHECKLIST.md). The original design plan is [WEDDING-SEATING-PLAN.md](WEDDING-SEATING-PLAN.md).

Built for **AWS Winter Hacks** (WeMakeDevs × AWS, Bharat Builds).
