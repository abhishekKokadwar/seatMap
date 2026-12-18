# SeatMap: two-day plan to win

**Window:** Sat Dec 19 and Sun Dec 20, 2026.
**Deadline:** the submission form closes at midnight IST at the end of Sunday, Dec 20, and the organisers say deadlines are strict. Plan to submit by 21:00 IST.
**Rule from the original plan that still holds:** a feature isn't done until it has tests and CI runs them.

> **Status after the overnight build (Dec 18–19):** F1, F2, F3, F5 and F6 are built and tested locally. U1 is mostly covered by what Abhishek had already built, plus small additions. **Nothing is deployed or committed yet.** See [HANDOFF.md](HANDOFF.md) for what is done, what is still unverified, and what to do next.

---

## 0. How Winter Hacks is judged (official)

Source: the [Winter Hacks page](https://www.wemakedevs.org/aws/winter) and its [rules](https://www.wemakedevs.org/aws/winter/rules), read on Dec 18. There are five criteria and no published weights:

| Criterion | What the page asks | What in this plan answers it |
|---|---|---|
| 1. Idea and impact | Who it's for, and why they'd use it *this season* | The story: families and planners in the winter wedding season. F1 (nobody alone), F2 (why something is impossible), late-RSVP repair |
| 2. Built on AWS | Using AWS is mandatory to win a prize, the video must show it, and naming AWS in the writeup is not enough | Step Functions, Lambda, DynamoDB, Cognito, Bedrock (F3), Amplify (F4), parallel solving (F6), all shown on screen in the video |
| 3. Design and usability | Would someone outside the team know what to do with it? | **U1 usability pass and stranger test (new Must)**, the F3 review screen, plain-language conflict cards |
| 4. The execution | Does it work? "One feature that runs beats five that almost do" | Feature freeze, E2E on the deployed URL, the tier rules in §5 |
| 5. The demo video | 3 minutes: what it does, who it's for, where AWS fits | §10 script |

**What this changes in the plan:**
- **Algorithm depth is not a criterion of its own.** It only scores through impact and execution. So depth has to be *visible and useful* (nobody alone, a proven score, named conflicts), not hidden in the model.
- **Usability counts as much as anything else.** That's why U1 is now a Must and chair-level seating (F7) drops to Could.
- **Many teams will build this same idea.** "Shaadi Seating Solver" is one of the six project ideas on the official page. A basic seating solver will be common, so being different is what wins.
- **Other submission rules:**
  - A deployed URL is not required, but F4 still makes the project easier to judge.
  - The writeup must list the AI coding tools used.
  - The repo history must match the event dates.

---

## 1. The problem with the current build, in one line

Today SeatMap is a solid *capacity puzzle*: put people at tables so the counts and a few rules hold. Judges will see "a form plus a solver". We need them to see **an AI-assisted social optimizer that proves the quality of its answer, explains what's impossible, and runs as a distributed AWS workflow.**

## 2. The pitch we are building towards

> A 400-guest wedding has about 10^641 possible table seatings (40^400). Families spend weeks on it. SeatMap reads your messy family lists with Amazon Bedrock, builds a relationship graph, and solves the seating across parallel AWS Lambdas. Nobody sits alone among strangers. It proves how close the answer is to the best possible, names the exact rules that clash when a request is impossible, and reseats late RSVPs moving the fewest guests.

## 3. What judges will see: six moments

Every feature below exists to make one of these moments land in the demo video.

| # | Moment on screen | Feature |
|---|---|---|
| 1 | A photo of a handwritten list and a WhatsApp-style note turn into guests and rules, with each source phrase highlighted. SeatMap asks "Which Arun?" | F3 Bedrock intake |
| 2 | Generate: the Step Functions graph fans out to 4 solvers, a score climbs, and the result reads "0 guests alone · 0 rule breaks · proven within 3 points of the best possible" | F1, F6, F8 |
| 3 | A "vs. a simple planner" row in the quality panel: 31 guests alone and 14 families split, versus 0 and 2. It's a row, not a toggle, because "Compare plans" already means the side-by-side view from PR #24 | F5 baseline |
| 4 | Click a table and see chair-by-chair seating: couples side by side, the wheelchair user next to their companion. Cut this from the video if F7 isn't built | F7 seat level (Could) |
| 5 | Late RSVP: "4 added · 1 existing guest moved · minimum proven" (already built, keep it) | existing repair |
| 6 | An impossible request: "These 3 rules clash: …" with one-click fixes that are verified to work | F2 conflict explanation |

## 4. Before and after

| | Now | After these two days |
|---|---|---|
| What is optimized | Warm-table wishes, households kept together | Plus a relationship graph (close / knows / avoid), nobody alone among strangers, bride/groom side mixing, user-chosen priorities |
| Granularity | Tables | Tables, then individual chairs |
| Answer quality | "optimal" or "feasible" | Score, proven bound, gap, and a comparison with a greedy baseline |
| Impossible input | Simple counting checks, then one fixed message | The smallest set of clashing rules, in plain words, plus verified fixes |
| Guest intake | Typed or CSV | Plus photo and free text through Bedrock, with human review |
| AWS | Lambda → Step Functions → DynamoDB, frontend only on localhost | Public hosting, parallel portfolio solving (Map state), per-table chair solving (Map state), separate verification step, Bedrock |
| Scale shown | 396 → 400 guests | 400 / 1,000 / 2,000 guests, with charts |

---

## 4b. Already built by the team (check before starting a feature)

- **PR #24, "Compare published and proposed seating side by side"** (branch `feat/compare-seating-plans`, open on Dec 18). On wide screens the seating step shows the published plan and the new proposal as two linked maps, with changed tables highlighted. It rewrites a large part of `frontend/src/pages/SeatingStep.tsx`.
  - **Track C:** the quality panel, the conflict card and the "vs. a simple planner" row all go in `SeatingStep.tsx`. Start them after #24 is merged, or branch from `feat/compare-seating-plans`, so you don't fight merge conflicts.
  - **Naming:** "Compare" now belongs to the side-by-side view. Don't add a second compare toggle.
- **Solver work on `feat/social-objective`** (local, not yet committed): F1 relations, nobody alone, weights, score breakdown, greedy starts and LNS. Solver files only, so it doesn't conflict with #24.

## 5. Scope

Finish each tier before starting the next.

| Tier | Feature | Owner track | Size |
|---|---|---|---|
| **Must** | F4 Public hosting and judge access | B | S |
| **Must** | F1 Relationship graph objective and quality proof | A | L |
| **Must** | F2 Minimal conflict explanation and verified fixes | A | M |
| **Must** | F3 Bedrock intake: text and photo → reviewed guests and rules | B + C | L |
| **Must** | U1 Usability pass and stranger test | C (everyone tests) | M |
| **Must** | F5 Greedy baseline and scale benchmark | A | M |
| **Should** | F6 Distributed portfolio solve and separate check step in Step Functions | B | M |
| **Could** | F7 Chair-level seating per table (Map state) and chair view | A + B + C | L |
| **Could** | F8 Live optimization progress (score and bound over time) | B + C | M |
| **Won't** | Multi-user roles, ring/sweep layout gestures, Textract, real-time collaboration | — | — |

Tracks: **A** = solver (Python), **B** = AWS and AI, **C** = frontend. With fewer than three people, see §9.

---

## 6. Agree this first: the data contract (30 minutes, Day 1 09:00)

All three tracks build against this shape, so agree it before anyone writes code. Every new field is optional, so old events and the existing tests keep working.

```jsonc
// Solver request: additions only
{
  "guests": [{ "id": "g001", "...": "existing fields", "side": "bride" }],   // "bride" | "groom" | ""
  "relations": [{ "a": "g001", "b": "g017", "kind": "close" }],              // "close" | "knows" | "avoid"
  "weights": { "alone": 50, "avoid": 30, "household": 10, "warm": 5, "close": 4, "knows": 1, "side_mix": 0 },
  "explain": true                                                           // compute a conflict set when infeasible
}

// Solver response: additions only
{
  "score": { "total": 12, "bound": 9, "proven_gap": 3,
             "alone": 0, "avoid_shared": 0, "household_splits": 2, "warm_missed": 1,
             "close_together": 188, "knows_together": 421 },
  "tables": { "T03": { "happiness": 0.92, "alone": 0 } },
  "seats": { "g001": 3 },                                                   // F7, chair index at its table
  "conflicts": [{ "rule": "apart:g012:g016", "text": "Raj and Vikram must sit apart" }],
  "fixes": [{ "remove": "lock:g016", "text": "Unlock Vikram from T03 → a seating exists" }],
  "baseline": { "alone": 31, "household_splits": 14 }                       // F5, demo comparison
}
```

Rule IDs (`together:a:b`, `apart:a:b`, `lock:g`, `need:g:warm`, `cap:T03:wheelchair` …) are stable strings, so the frontend can map a conflict back to the rule it shows.

---

## 7. Feature specs

### F1 · Relationship graph objective and quality proof (Must, track A)

**Why judges care:** it turns a capacity puzzle into real seating optimization. It's the answer to "the algorithm is too light".

**Model** (in `solver/seating/model.py`, with the domain additions in `solver/api/seatmap_core/domain.py` and `input.py`):

- **Nobody alone (S3), the cheap formulation.** For each guest `g` who knows at least one person (relation or household mate), add `alone[g] ≥ x[g,t] − Σ_{b ∈ N(g)} x[b,t]` for every table `t`. That's about 16k linear constraints and 400 new booleans, with no pair variables. Weight it highest among the preferences.
- **Avoid pairs (S4, soft "apart").** For each table `t`: `z[p,t] ≥ x[a,t] + x[b,t] − 1`. Penalize `Σ z`.
- **Close / knows reward (S5).** `y[p,t] ≤ x[a,t]`, `y[p,t] ≤ x[b,t]`, only for tables both guests may use. Reward `Σ y`. That's the costly part (pairs × tables), so:
  - collapse each required-together group into one unit before building variables (the union-find in `precheck.py` already exists);
  - cap each guest at their 8 strongest relations;
  - keep the two-phase approach: find a feasible seating first, then optimize.
- **Side mixing (optional S6):** a per-table penalty when one side has more than 80% of a table. Default weight 0; turned on by the "Mix the families" preset.
- **Priorities:** `weights` from the request, with three presets in the UI: *Family first*, *Comfort first*, *Mix the families*.
- **Quality proof:** after optimizing, read `solver.objective_value` and `solver.best_objective_bound`. Return `proven_gap = total − bound`. Show it as "proven within N points of the best possible". When N = 0, say "best possible, proven".
  - **Measured on Dec 18:** the bound is tight for small events and useful on the demo (41, against a best of about 240). On a 400-guest event with about 1,200 random relations it stays at 0. So the UI shows "best possible, proven" only when the gap is 0. Otherwise it shows "N% fewer missed wishes than a simple planner", from F5.
- **Search, as built:** two greedy starts (social and naive), then large neighbourhood search that re-solves 3 tables at a time exactly with CP-SAT (`seating/lns.py`), then a final full CP-SAT pass for the bound. Small events still go straight to exact CP-SAT.
- **Repair:** keep the movement weight above the largest possible preference total. Recompute that maximum, because the new terms change it.

**Checker:** extend `solver/api/seatmap_core/check.py`. It must compute every new score term *independently*, without importing anything from the model. That's the existing discipline, and it's a strong point to mention to judges.

**Tests:**
- a brute-force check on 6–8 guests that the model's best score equals the best of all enumerated seatings (extend `test_bruteforce.py`);
- one test per new term;
- legacy fixtures still give the same penalty (the worked example stays at 1).

**Done when:** the 400-guest demo has 0 guests alone, reports a proven gap, and stays inside the 20 s API budget.

### F2 · Minimal conflict explanation and verified fixes (Must, track A)

**Why judges care:** "it tells you *which* rules clash" is what separates a toy from a product, and few teams will have it.

**Design** (new `solver/seating/explain.py`):

1. Run this only when the normal solve returns INFEASIBLE and `precheck` found nothing.
2. Build an "explain" model. Every user rule gets an assumption literal and is enforced with `only_enforce_if(lit)`. That covers:
   - together pairs, apart pairs and locks;
   - each guest's need flags (enforce `x[g,t] = 0` instead of removing the variable);
   - each table's seat and wheelchair capacities.

   "One table per guest" (H1) stays unconditional.
3. Solve with `add_assumptions(...)`. On INFEASIBLE, read `sufficient_assumptions_for_infeasibility()`. Use `num_workers = 1` for this pass, and **check on Day 1 morning that core extraction works with the installed OR-Tools version**.
4. **Shrink the set:** drop one rule at a time and re-solve with a 0.5–1 s limit. If the rest is still infeasible, leave that rule out. Stop after about 6 s. Label the result "minimal" only if the loop finished, otherwise "a small set".
5. **Verified fixes:** for each rule in the set, solve the *full* event without that rule. Return up to three removals that really produce a seating. For a hard "apart", also offer "make it a preference" (the soft avoid from F1).
6. Map every rule ID to a sentence with guest names, for example "Vikram is locked to T03", "T03 has 1 wheelchair space".

**Demo fixture:** add an impossible variant that `precheck` *cannot* catch, so the deep explanation is what finds it. For example:
- Raj must sit apart from Vikram;
- Vikram must sit with Meera;
- Meera is locked to T03;
- Raj needs a draught-free table, and the only draught-free table with room is T03.

**Frontend:** a conflict card in `SeatingStep.tsx` lists the sentences. Each verified fix is a button that applies the change and re-runs.

**Tests:** known 3-rule clashes come back exactly. The set is minimal (removing any one rule makes that subset feasible). Every listed fix is feasible. The explanation respects its time limit.

### F3 · Bedrock intake: text and photo → reviewed guests and rules (Must, tracks B + C)

**Why judges care:** it's the visible AI moment, and Bedrock is the AWS service judges expect to see in 2026. The human-review step shows maturity.

**Backend:**
- **New function** `solver/intake/handler.py` (Python 3.12, `anthropic` SDK with `pydantic`, packaged with its own `requirements.txt`).
- **Model call:**
  - Client: `AnthropicBedrockMantle(aws_region=...)`. Model: `anthropic.claude-opus-5-5`.
  - Request: structured outputs (`client.messages.parse()` with a Pydantic schema) and `output_config={"effort": "low"}`, for speed.
  - Photos go in as a base64 image block. No Textract needed, because Claude reads handwriting directly.
  - Bedrock has no server-side refusal fallback, so register the SDK's client-side `BetaRefusalFallbackMiddleware`.
- **Schema:**
  - `guests[{name, household, side, needs[], source_quote}]`
  - `rules[{kind, a, b, required, source_quote}]`
  - `ambiguities[{text, candidates[]}]`
- **Deterministic resolution step (no AI):** match names to existing guest IDs exactly and case-insensitively. Two matches become an ambiguity. **Never trust IDs the model invents.** A rule that names an unknown person becomes an ambiguity, not a rule.
- **Async API, because a Bedrock call can exceed the HTTP API's 30 s limit:**
  - `POST /imports` stores the request, invokes the intake function asynchronously and returns an id.
  - `GET /imports/{id}` returns `running`, `done` or `failed`.
  - Results go in DynamoDB, scoped to the owner, like events.
- **Template:** an `IntakeFunction` with Bedrock invoke permission for that model (confirm the IAM action the Mantle endpoint needs). Also add the two routes.

**Frontend:**
- `ImportDialog.tsx` gets a "Note or photo" tab.
- The review screen puts the source text or photo on the left, with each `source_quote` highlighted. The right side shows editable guests and rules plus "Which Arun?" chips.
- **Confirm** merges everything into the event. Nothing reaches the solver without review.

**Demo inputs:** write a real handwritten list and photograph it, plus a Hinglish WhatsApp-style note ("Nani ko heater ke paas bithana, Raj aur Vikram ko alag rakhna"). Real inputs, not faked.

**Tests:** unit tests use recorded model responses (no network) to cover name resolution, ambiguity, unknown names and schema rejection. One live test runs only when an environment variable is set. Add an E2E test of the review flow using `fakeAws.ts`.

### F4 · Public hosting and judge access (Must, track B, do tonight if possible)

The frontend only runs on localhost today (the CORS list in `template.yml` shows it). **Judges must be able to click a link.**

- Host the Vite build on **Amplify Hosting**, connected to `main` so it redeploys on push. If that fights you for more than 30 minutes, fall back to S3 + CloudFront in `template.yml`.
- Add the hosted domain to `CorsConfiguration.AllowOrigins`.
- Create a judge user in Cognito. Public sign-up stays off. Put the login in the submission notes. Keep `#/demo` working without a login.
- **Done when:** the deployed URL loads on a phone, signs in, and generates a seating.

### U1 · Usability pass and stranger test (Must, track C, everyone tests)

**Why judges care:** criterion 3 asks whether someone outside the team would know what to do.

- **First run:** a new event opens with a one-line guide ("Set up the hall → add guests → generate") and a **Try the sample wedding** button that loads the demo fixture. A judge sees a seating in two clicks.
- **Plain words everywhere:**
  - "Guests alone: 0", not "S3 penalty".
  - "Proven within 3 points of the best possible", with a short tooltip explaining what that means.
  - Rule chips read as sentences ("Raj stays apart from Vikram").
- **Every waiting state says what is happening:** "Reading your list…", "4 solvers searching…", "Checking the result…". Every error says what to do next.
- **The stranger test (Day 2, 12:00):** someone who isn't on the team gets the URL with no help and is asked to "seat the sample wedding, then add a late guest". Note every place they hesitate and fix the top three before the freeze.
- **Done when:** the stranger finishes both tasks without being told where to click.

### F5 · Greedy baseline and scale benchmark (Must, track A)

**Why judges care:** numbers prove the algorithm isn't light. A side-by-side with a naive planner makes the gap obvious.

- `solver/seating/baseline.py`: greedy first-fit by household, largest first, respecting hard rules with no backtracking. That's what a spreadsheet or a simple app does. It's allowed to fail, and its failures are part of the story.
- `solver/scripts/generate.py`: realistic synthetic weddings with fixed random seeds. It produces:
  - households of 2–6, and bride and groom sides;
  - friend clusters (college, office, neighbours) via a stochastic block model;
  - about 5% guests with needs, a few apart and avoid pairs.
- `solver/scripts/benchmark.py`: runs SeatMap and the baseline at 400 / 1,000 / 2,000 guests and records:
  - violations, guests alone, avoid pairs sharing, households split, warm wishes missed;
  - close pairs seated together;
  - time to first seating, final gap, and repair moves.

  It writes `docs/benchmarks/results.json`, a markdown table and two PNG charts (matplotlib).
- **CI:** keep the 400-guest run. Run 1,000 and 2,000 offline and commit the results.
- **Payload limit:** Step Functions input is capped at 256 KB. A 2,000-guest request is larger, so either keep the API at 1,000 and show 2,000 from the offline benchmark (recommended for these two days), or store the event snapshot in S3 and pass its key.

### F6 · Distributed portfolio solve and separate check step (Should, track B)

**Why judges care:** it turns "a Lambda calls a solver" into a visible cloud-distributed optimization graph. It also matches the "cloud distribution" angle from the topic list.

- Raise `SolverFunction` memory from 3008 MB to 10240 MB (6 vCPUs). New accounts can have a lower memory limit, so **check the quota tonight**.
- The state machine becomes: **Validate → Portfolio solve (Map over 4 configs) → Pick best → Independent check → [F7 Seat tables (Map)] → Save plan.**
  - The 4 configs use different random seeds and search settings, and one is warm-started from the greedy baseline. Each runs on its own Lambda with the full time budget.
  - **Pick best** keeps the lowest score that passes the checker.
  - **Independent check** becomes its own Lambda state (reusing `check.py`), so it shows up in the graph.
- **Honest framing for judges:** "4 × 6 cores of search in the same wall-clock time, and every answer is re-verified by code that shares nothing with the solver."
- Extend `test_workflow_aws.py`. Screenshot the execution graph for the README and the video.

### F7 · Chair-level seating per table (Could, tracks A + B + C)

Build it only if the Day 1 gate passed and U1 is on track.

**Why judges care:** it's the most visual upgrade, and a clean example of hierarchical optimization (tables first, then chairs).

- `solver/seating/seats.py`: one small CP-SAT model per table (up to 12 guests, chairs in a ring, wheelchair spaces at fixed chair positions).
  - Hard: required-together pairs sit side by side where possible; wheelchair users take wheelchair positions next to a companion.
  - Soft: reward close and knows neighbours; never put an avoid pair side by side.
  - Each table solves in under 1 s.
- A `SeatsFunction` (same image, different handler) runs in a Step Functions **Map over tables** with up to 40 at once.
- Frontend: clicking a table in `Hall.tsx` opens a chair ring with names. The chair drawing already exists (`CHAIR_RING`). Draw a line between neighbours who know each other.
- The checker validates chair rules independently. Add tests per rule.

### F8 · Live optimization progress (Could, tracks B + C)

- A CP-SAT solution callback writes `(seconds, score, bound)` at most once a second to DynamoDB, keyed by run id.
- `GET /seatings/{id}` returns `progress[]`, and the seating screen draws a small chart of score falling towards the bound.
- **Build it only if every Must is green by Day 2 at 12:00.**

---

## 8. Timeline

### Tonight, Dec 18 (optional, about 2 h, high value)

- [ ] **You, in the AWS console:** turn on Bedrock model access for Claude Opus 5.5 and check that the Mantle endpoint is offered in `ap-south-1`. If it isn't, pick the nearest region that offers it for the intake function only.
- [ ] **You:** check the Lambda memory quota (you need 10240 MB for F6).
- [ ] **You:** decide who takes tracks A / B / C.
- [ ] F4: get the current frontend hosted, so the URL exists from day one.

### Day 1, Sat Dec 19: depth

| Time | Track A (solver) | Track B (AWS + AI) | Track C (frontend) |
|---|---|---|---|
| 09:00–09:30 | Agree the data contract (§6) together | ← | ← |
| 09:30–13:00 | F1 model terms, checker, brute-force tests. Check that core extraction works | F4 finish hosting and judge user, then start F3 intake function | Relations editor (Close / Knows / Avoid chips with `GuestPicker`), side selector, priority presets |
| 13:00–14:00 | Lunch, then merge to `main` and keep CI green | ← | ← |
| 14:00–18:00 | F2 explain, shrink loop, verified fixes, impossible fixture | F3 async API routes, template, recorded-response tests | Quality panel (score, alone, gap), conflict card with fix buttons, all against mocked responses |
| 18:00–21:00 | F5 baseline, generator, first benchmark numbers | Deploy, then live-test F1 + F2 + F3 on the stack | F3 review screen (source highlights, "Which Arun?") wired to the API |
| **21:00 gate** | **The deployed URL shows F1, F2 and F3 end-to-end on 400 guests.** If not, Day 2 morning finishes them and F7 is dropped | | |

### Day 2, Sun Dec 20: usability, spectacle and submission

| Time | Track A | Track B | Track C |
|---|---|---|---|
| 09:00–12:00 | New demo fixture (sides, friend clusters, impossible variant), re-export `#/demo`. Then F7 `seats.py` only if the Day 1 gate passed | F6 portfolio Map, check state, memory bump. Then the F7 seat Map only if Track A builds it | U1: first-run guide, sample-wedding button, plain-language labels, waiting and error states. "vs. a simple planner" row in the quality panel |
| 12:00 | **Stranger test (U1)** with someone outside the team | ← | ← |
| 12:00–14:00 | 1,000 / 2,000 benchmark charts, fixes from the stranger test | Deploy and run live tests. F8 only if everything is green | Top three fixes from the stranger test, phone check, `#/demo` polish |
| **14:00** | **Feature freeze.** Only fixes after this | | |
| 14:00–16:00 | Bug bash: full E2E suite on the deployed URL, then fix | README and writeup: problem, build, where AWS fits, architecture diagram, benchmarks, **AI coding tools used** | Run the demo script end-to-end three times |
| 16:00–19:00 | Record the video (§10), two takes, edit, upload to YouTube (unlisted) | ← | ← |
| 19:00–21:00 | Submission form, signed-out check of the video link, final deploy check, judge login test from a fresh browser | ← | ← |
| 21:00–24:00 | **Buffer. Don't touch `main`.** The form closes at midnight IST | | |

---

## 9. If you are fewer than three people

Work strictly in this order and stop wherever time runs out. Each step still leaves a working, demoable product.

1. F4 hosting
2. F1 nobody alone and close/knows reward, plus the quality proof
3. F2 conflict explanation
4. U1 first-run guide, sample-wedding button, plain labels, stranger test
5. F3 Bedrock intake (text first, photo second)
6. F5 greedy comparison and benchmark charts
7. F6 portfolio Map (without chair seating)
8. Demo fixture, writeup, video

Drop F7 and F8.

---

## 10. Three-minute demo script

| Time | What happens | What the voice says |
|---|---|---|
| 0:00–0:15 | Messy family WhatsApp chat on screen | "It's winter wedding season. A 400-guest shaadi has 10^641 possible seatings, and families argue about it for weeks. SeatMap is for the family member or planner stuck with that job." |
| 0:15–0:45 | Upload a handwritten-list photo and paste a Hinglish note. Guests and rules appear with highlighted sources. Answer "Which Arun?" | "Amazon Bedrock reads it. Nothing reaches the solver until you approve it." |
| 0:45–1:20 | Generate. The Step Functions graph fans out to 4 Lambdas, the score falls towards the bound. Result: 0 alone, 0 rule breaks, proven within N points | "Four solvers race in parallel. A separate checker re-verifies the winner." |
| 1:20–1:35 | Toggle the greedy comparison: 31 alone, 14 families split | "This is what a simple planner does." |
| 1:35–1:55 | Click T03: chair ring, couples side by side, wheelchair user next to their daughter | "Then every table is solved chair by chair, all tables at once." |
| 1:55–2:20 | Publish v1. Four late RSVPs arrive. The side-by-side view (PR #24) shows v1 and v2 as linked maps, with "4 added · 1 existing guest moved · minimum proven" | "Late RSVPs move as few people as mathematically possible." |
| 2:20–2:45 | Add the impossible request. "These 3 rules clash." Click a verified fix and it resolves | "When something is impossible, SeatMap tells you exactly why, and how to fix it." |
| 2:45–3:00 | Architecture diagram and 2,000-guest benchmark chart | "SeatMap. Built on AWS, live at …" |

Record at 1600 × 1000. Use the deployed URL, not localhost, and say so on screen.

**The rules require the video to show AWS** (naming it isn't enough). Show the Step Functions execution graph in the AWS console at 0:45, Bedrock named on the intake screen at 0:15, and the architecture diagram at 2:45. Keep the whole video under 3:00, upload it to YouTube as unlisted, and open the link in a signed-out browser before submitting.

---

## 11. Submission checklist

- [ ] Public URL works from a fresh browser and a phone. The judge login is tested.
- [ ] `#/demo` works without a login.
- [ ] README: pitch, live link, judge login, video link, architecture diagram, benchmark table and charts, how the engine works (graph objective, proven bound, conflict sets, repair), how to run tests.
- [ ] Video is under 3:00, on YouTube (public or unlisted), shows AWS on screen, and the link opens in a signed-out browser.
- [ ] Writeup covers the problem, the build and where AWS fits, and **lists the AI coding tools used** (for example Claude Code).
- [ ] CI green on `main`. The benchmark artifact is attached.
- [ ] The repo is public (required). No secrets in the repo (`.env.local` ignored).
- [ ] Every commit falls inside the event window (Dec 17, 8 AM IST, to the deadline). Don't import old code or rewrite history: a history that doesn't match the event dates disqualifies the whole team.
- [ ] Every team member has done student verification on AWS Builder Center.
- [ ] One submission per team, on the hackathon's own form, at least 3 hours before midnight IST.

---

## 12. Risks and what to do about them

| Risk | Early warning | Response |
|---|---|---|
| The close/knows pair variables make the 400-guest solve too slow | Day 1 13:00 run takes more than 15 s to its first seating | Collapse together-groups into units, cap 8 relations per guest, keep "nobody alone" (cheap) and drop the close/knows reward to the top 3 per guest |
| Core extraction doesn't work with multiple workers or this OR-Tools version | Day 1 morning check fails | Single worker for the explain pass. If still stuck, deletion-based shrinking from the full rule list with short solves |
| Bedrock access or region isn't ready | Tonight's console check | Run the intake function in a region that has it (only that function). Fallback demo: text-only intake |
| A Bedrock call is slow or occasionally wrong | Recorded-response tests and the review screen catch it | `effort: low`, an async API, a required human review, and a deterministic name-resolution step |
| Lambda memory quota is below 10240 MB | Tonight's quota check | Request an increase now. Meanwhile, run the portfolio on 3008 MB with 2 workers each |
| The deploy breaks late on Day 2 | Feature freeze at 14:00 | Only fixes after the freeze. `#/demo` is the recorded fallback |
| Scope creep | Anything not in §5 | It waits until after submission |
| Many teams submit the same "Shaadi Seating Solver" idea from the official list | Expected | Lead the video with what only SeatMap does: Bedrock intake, nobody alone, proven score, named conflicts, minimum-move repair |
| Something half-works at the freeze | 14:00 check | Hide it. The rules say one feature that runs beats five that almost do |

## 13. Things only you can do (in the AWS console or with the team)

1. Turn on Bedrock model access, and confirm the region (tonight).
2. Check or raise the Lambda memory quota (tonight).
3. Connect Amplify Hosting to the GitHub repo (tonight or Day 1 at 09:00).
4. Create the judge user in Cognito and decide how the login is shared.
5. Make sure every team member has done student verification on AWS Builder Center.
6. Find the submission form link. It isn't on the public pages; check the hackathon page after check-in, or ask the organisers.
7. Line up one person outside the team for the stranger test on Sunday at 12:00.
