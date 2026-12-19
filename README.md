# SeatMap

**Winter wedding seating that adapts to late RSVPs.** SeatMap helps organizers seat families together, reserve accessible places and decide who actually needs to move when the guest list changes.

[Open the guided demo](https://seatmap-tau.vercel.app/#/demo) · [Technical report (PDF)](docs/SeatMap-report.pdf) · [Developer guide](docs/development.md) · [CI runs](https://github.com/abhishekKokadwar/seatMap/actions/workflows/ci.yml)

**YouTube walkthrough** · Link coming soon.
<!-- Replace the line above with [Watch the SeatMap demo on YouTube](VIDEO_URL) after upload. -->

Built for AWS Bharat Builds Winter Hacks 2026.

![SeatMap preview showing four arrivals, Rohan moving from T03 to T12, and version 1 still published](docs/assets/replan.png)

## Four seats are free. Why does anyone have to move?

In the guided wedding, the four free places are at T12. Savitri needs to sit with her sister Shanti, whose place is locked at a full T03. Leaving everyone in place cannot work. Moving Rohan to T12 makes room for Savitri, and the other three arrivals join Rohan at T12.

**One move is enough, and zero is impossible.** That proves the movement minimum for this example. The organizer can inspect the change while ushers continue to use the published roster.

| Stage | Organizer sees | Usher roster |
| --- | --- | --- |
| Publish the first plan | 396 of 396 seated, four places available | v1 · 396 guests |
| Four guests confirm | 396 of 400 seated | v1 stays live |
| Review the replan | 400 seated, one returning guest moved | v1 until publication |
| Publish v2, then request a ninth wheelchair space | Eight spaces available in the venue. The new request is blocked. | v2 · 400 guests |
| Venue approves another space at T01 | Preview for 401 guests with no further moves | v2 until v3 is published |

The [guided demo](frontend/src/demo/scenario.json) replays a saved solver scenario without signing in. Its starting layout deliberately groups the free places at T12. The signed-in planner submits live jobs to AWS. A fresh solve can select a different guest or table.

## Plan a wedding

1. **Hall** · Position tables, set ordinary seats and wheelchair spaces separately, then mark warmth, draughts and step-free routes. Overlays reflect the organizer’s settings.
2. **Guests** · Upload a CSV or paste rows. Review counts, invalid rows and possible namesakes before adding people.
3. **Rules** · Lock a table, keep companions together, separate guests or record who knows whom. A family label is a preference. A together rule is mandatory.
4. **Seating** · Generate a draft, inspect tables and publish. A late RSVP opens a comparison where both maps share a zoom level. Search and CSV export in the usher roster use the published snapshot.

![Temperature view of 40 tables, including 15 warm tables and six draughty tables](docs/assets/hall.png)

**Try your own run.** Start an empty event and import [396 guests](docs/01-guests-396.csv), then [four arrivals](docs/02-late-rsvp-4.csv) and finally [one wheelchair request](docs/03-wheelchair-request-1.csv). Each file adds guests. The [setup instructions](docs/development.md#reproduce-the-wedding) cover table capacities and rules that CSV cannot encode.

## Architecture

```mermaid
flowchart TB
    UI["Organizer · React + Vite on Vercel"] -->|Sign in| Auth["Amazon Cognito"]
    UI -->|Bearer token| Gateway["Amazon API Gateway"]
    Auth -.->|JWT issuer| Gateway
    Gateway --> API["API Lambda · Python"]
    API <-->|Event revisions and published roster| E[("DynamoDB · Events")]
    API <-->|Start run and poll result| SF["AWS Step Functions"]
    SF -->|Invoke| Solver["Solver Lambda · OR-Tools CP-SAT"]
    ECR["Amazon ECR"] -.->|Container image| Solver
    Solver -->|Checked result| Choice{"Valid seating?"}
    Choice -->|Yes| P[("DynamoDB · Candidate plans")]
    Choice -->|No| Reason["Return explanation to organizer"]
```

**Saving and publishing are separate operations.** Step Functions saves a valid candidate. Publication goes through the API, which rechecks the assignment and conditionally updates the event’s published snapshot. A stale preview cannot overwrite a newer version.

<details>
<summary>See the successful AWS execution graph</summary>

![AWS Step Functions execution through Solve seating, Pick best, Seating found and Save plan](docs/assets/aws-workflow.png)

The green path comes from a Step Functions execution export. An infeasible result can finish successfully through **Explain why not** without writing a candidate.

</details>

## How the solver decides

- [Validate and precheck](solver/seating/precheck.py) guest IDs, capacity, eligibility and contradictory rules. An independent [checker](solver/api/seatmap_core/check.py) verifies hard rules and scores preferences.
- [Generate](solver/seating/model.py) starts with checked candidate plans. CP-SAT searches for a valid seating when needed. Larger cases use neighborhood search to improve groups of tables within a time budget.
- [Repair](solver/seating/repair.py) first tries to keep every returning guest in place. If moves are necessary, reducing movement takes priority over all six weighted preferences. SeatMap reports a proven minimum only when the search establishes it.
- [Explain](solver/seating/explain.py) identifies conflicting requirements within the remaining budget. A timeout alone does not establish impossibility.

![Blocked ninth wheelchair request, with the published roster protected and a retry action](docs/assets/recovery.png)

## Measured results

[CI run 50494077831](https://github.com/abhishekKokadwar/seatMap/actions/runs/50494077831) · [Raw measurements](docs/benchmarks/repair-ci.json)

| Operation | Seated | Hard-rule violations | Duplicate assignments | Solver time |
| --- | ---: | ---: | ---: | ---: |
| Initial generation | 396 / 396 | 0 | 0 | 10.047 s |
| Late RSVP repair | 400 / 400 | 0 | 0 | 0.583 s |

The repair proved one move was necessary. These are timings for one CI run, excluding network and AWS orchestration. The initial plan was feasible. Its preference score was not proven optimal.

A [separate synthetic benchmark](docs/benchmarks/results.md) compares SeatMap with a simple planner that places constrained guests first. On 400 guests across 42 tables, the number seated without anyone they knew fell from **54 to 2**. The weighted penalty fell from 1,522 to 748. Larger offline runs cover up to 2,000 guests. The hosted API limits requests to 1,000 guests, 100 tables and 256 KiB of serialized workflow input.

## Run locally

With Node.js 24 and npm, start the guided demo from the repository root.

```sh
cd frontend
npm ci
npm run dev
```

Open [localhost:5173/#/demo](http://localhost:5173/#/demo). The guided route uses fictional data and needs no AWS credentials. For the signed-in planner, Python setup, CI checks, API routes and SAM deployment, see the [developer guide](docs/development.md).

## Data and optional imports

CSV parsing runs in the browser. Once confirmed, guest data in the signed-in planner is saved to the event. The saved Gemini example uses fictional data and makes no inference request. Live text and photo extraction require separate provider configuration and review. Keep API keys on the server. Use fictional data only for the free-tier example.

## Project resources

[Source layout and operations](docs/development.md) · [Project report](docs/SeatMap-report.pdf) · [Benchmark data](docs/benchmarks/results.json) · [Original design plan](WEDDING-SEATING-PLAN.md)
