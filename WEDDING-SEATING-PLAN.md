# SeatMap · Winter wedding seating plan

## The wedding-day promise

A family coordinator can tell Nani where she is sitting. A planner can explain why that table works. When four cousins confirm on the morning of the wedding, both can see exactly whose table would change before ushers receive a new list.

Design for one shared event with multiple collaborators. A family hosting its own wedding can own and publish the plan. A professional planner can own several events and invite family members to update households and RSVPs in a specific event. An usher gets a searchable published guest list. Keep private separation rules and accommodation notes out of that view and all printed lists.

## Walkthrough and screen decisions

My events opens on Upcoming. Past events gives the team access to final seating plans. Each wedding shows its date, venue and next action. Create event opens a separate details form. [Open the screen preview](./SCREEN-PREVIEW.html). The overview resumes the first unfinished step and links back to each completed step.

| Step | Screen | Organizer action |
|---|---|---|
| 1 | Create event | Enter the wedding name, date, venue and estimated guest count. |
| 2 | Define layout | Generate a room from table templates. Adjust individual tables, mark warm and draughty areas, and confirm usable capacities and accessible routes with the venue. Reopen this step if guest needs change. |
| 3 | Add guests and requests | Add a household manually, paste a list or a natural-language note, import a CSV, or upload a photo of a guest list. |
| 4 | Review guests and rules | Compare the original input with editable household records. Resolve unclear names, RSVPs and requests. Confirm the reviewed records for use in seating. |
| 5 | Generate and review seating | Search the roster or select a table on the map. Inspect unmet preferences, try a move with validation and lock placements before publishing. |
| 6 | Publish and use the plan | Publish the approved version for usher lookup and printing. For a late RSVP, update the household, review arrivals and proposed moves against the published roster, then publish or discard the draft. Discarding a draft preserves the recorded RSVP. |

### From a family list to reviewed guest records

Suppose a photo lists two guests named Arun and a family note says “Keep Arun and Dev at different tables.” Show the photo or source text beside the extracted households. Flag unclear handwriting for correction and ask the organizer to select which Arun the note means. Show the resulting rule as an editable sentence with both full names and a Required or Preferred setting. Leave missing RSVPs pending. Let the reviewer merge duplicates or keep distinct guests with the same name.

Internally, each approved guest becomes a node with a stable ID. Household membership and requests involving two people link those IDs. A request such as “Nani needs a draught-free table” attaches directly to her record. The family reviews names and sentences in a household list. Only approved records and resolved rules enter the solver.

### Venue layout editor · interaction plan

The family or event team opens a top-down hall immediately after creating the event. A faint booking-style grid fills the usable floor. Each occupied cell represents one table. Chairs around the symbol indicate its template. The header contains the event name, Undo and Continue to guests. A small floating toolbar contains Select, Grid and a pattern picker with a Ring thumbnail. Keep the stage, entrance and dance floor visible as landmarks.

| Gesture | What appears under the pointer | Result on release |
|---|---|---|
| With Grid active, sweep from one cell to another | A snapped rectangle fills with ghost tables. A small label reads “3 × 4 · 12 tables”. Dragging back shrinks the preview. | Place the entire block as one undoable change. Show its table and place counts. |
| Choose Ring from the visual picker, then press at the desired centre and drag outward | A centre pin stays under the starting point. An orbit follows the pointer, with evenly spaced ghost tables. Count updates at spacing thresholds. | Place the ring at that point. Leave the centre open for the dance floor. |
| Drag an existing group, or pull the rim handle of a placed ring | Its footprint follows the pointer. Resizing a placed ring keeps its table count and IDs. | Save the new positions together. Select one table to move it separately or edit its capacity. |
| Drag across a wall, through an existing table or onto a fixed fixture | Hatch the conflicting footprints and mark them with a cross. | Keep the previous layout. A brief status identifies the obstruction. Undo reverses a successful drop in one action. |

The centre pin may sit inside the dance floor. Only actual table footprints must clear it. Use the venue's table footprint and spacing preset to preview fit. The venue team confirms accessible routes and capacities separately. A selected table opens a compact card for ordinary places, wheelchair spaces and zone attributes. Moving assigned tables keeps their identities and triggers the existing impact review before publication.

On touch, one finger draws with the active tool and two fingers pan or zoom. Provide a tap alternative for dragging: tap opposite corners for a grid, or tap the centre and outer edge for a ring. Keyboard users can navigate a focusable grid with arrows and mark the same two points with Enter. Escape cancels a preview. Keep guidance in accessible names and optional tooltips. Show counts and conflicts on the floor where the decision happens.

**Libraries for the later build.** Use React with Konva and react-konva for the 2D hall, pointer events and draggable table groups. In Next.js, mount the editor on the client. Implement snapping, ring spacing and collision checks as layout logic shared by pointer and keyboard input. Keep transient previews separate from committed table records. Use React state for selection and undo history and a Radix Dropdown Menu for the pattern thumbnails. [React Konva](https://konvajs.org/docs/react/index.html) · [Konva dragging](https://konvajs.org/docs/react/Drag_And_Drop.html) · [Radix Dropdown Menu](https://www.radix-ui.com/primitives/docs/components/dropdown-menu)

[View the grid and ring design preview](./LAYOUT-PREVIEW.png).

**Design review.** Show the same hall in two states: sweeping out a block, then positioning a ring beside it. Ask a planner to create twelve tables, place a ring around the dance floor and undo the ring. Check whether they can predict the result before release without coaching. The existing HTML walkthrough represents the earlier layout concept.

### Sketch of the review screen

Illustrative values for a draft after four new confirmations

~~~text
Mehta wedding     Published v1 • Reviewing draft v2
400 / 400 seated       4 arrivals       1 returning guest moves

Find guest or table [____________]       [Show changed tables]
Hall plan                                Table W3 · Inner hall
[W1] [W2] [W3 selected]                  10 of 10 places used
[C1] [C2] [C3]                           View roster | Lock placements
Entrance                                 Wheelchair positions used 1 / 1

Changes    Meera    C2 → W3              [Review all 5 changes]
                                         [Discard draft] [Publish v2]
~~~

Use text labels alongside zone colours, keyboard-operable table selection and a “Move to table” menu. On a phone, open the selected table as a detail page with a back link that preserves search. A pending run shows its current stage. A failed run keeps the last published roster one tap away.

## Assignment decisions for the later build

Assign people to **tables** in the first release. Store the room boundary, fixtures and per-table position, rotation, shape and confirmed counts of ordinary places and wheelchair spaces in a versioned layout. Capacity is the sum of those two counts. Any chairs removed to create wheelchair space are excluded from the ordinary count. Bind each solve to that layout revision and record it on the plan. The solver uses capacities and venue-confirmed attributes. Individual chair assignments and automatic aisle-clearance calculations are later extensions.

Use Python OR-Tools CP-SAT. Model a binary assignment for each eligible confirmed guest and table. Require exactly one assignment per guest. Cap ordinary and wheelchair occupancy independently. Restrict eligibility for required warmth, draught protection, accessible route and locked table. Use equal assignment variables for required companions and forbid a separated pair from sharing any table. Record individual requests explicitly. Family membership alone implies a preference to sit together.

For a first plan, satisfy all requirements and then minimize a preference penalty. Start with one point per missed warmth request and one per extra table used by a household. Show these counts individually so hosts can judge the trade. During repair, prioritize the number of returning guests who change tables ahead of preference quality. An integer movement weight greater than the maximum total preference penalty implements that ordering. New arrivals and departures carry no movement penalty.

Start a repair with the published assignments as hints and try the affected tables with other tables temporarily fixed. A feasible zero-move repair already achieves the movement goal. If the restricted search fails or requires a move, widen to the full room within the remaining time and retain the best validated candidate. User locks stay binding throughout. Claim a minimum only when proved.

Precheck capacity, compatible places and direct contradictions. Example message — “Three guests need a wheelchair position in the inner hall. The venue lists two. Review inner-hall tables.” A proven infeasible model should prompt a rule or layout review. A timeout without a candidate should offer another run. A feasible candidate can go to review even when optimality is unknown. Independently recheck assignments and constraints before publication. [OR-Tools solver outcomes](https://developers.google.com/optimization/cp/cp_solver)

## AWS design

1. Host a React app on Amplify. Use Amplify Auth with Cognito for sign-in and Amplify Data with AppSync and DynamoDB for event records. Enforce event membership and role on the server. Give ushers a separate published projection containing only lookup fields. [Amplify Data](https://docs.amplify.aws/react/build-a-backend/data/)
2. A Generate or Repair action calls a Lambda that verifies edit access, captures an immutable input revision and starts a Step Functions Standard execution. Return a run ID so a planner can close the tab and come back.
3. Step Functions invokes Lambda tasks to validate inputs, solve, independently check the result and save a draft with its change list. Package the Python solver and native OR-Tools dependency in a Lambda container image. Pass snapshot identifiers between tasks. Persist stage and result by run ID. Retry transient service errors with backoff and make repeated writes idempotent. [Step Functions Lambda integration](https://docs.aws.amazon.com/step-functions/latest/dg/connect-lambda.html)
4. The client reads run status through Amplify Data. Publishing requires owner or designated publisher permission and an atomic conditional update against both the input revision and the published base version. If someone edits an RSVP during solving, mark the draft stale and offer regeneration. Usher lookup always follows the published version pointer.

For guest intake, store uploaded images privately under the event. A Lambda import task reads CSV rows, extracts text from photos with OCR, and converts free text into proposed guest records and rules. Save these with the source excerpt in an ImportDraft. Confirmation writes the reviewed records once per import ID. If extraction fails, keep the manual entry path available. Ushers can access only the published lookup view.

Core records are Event, EventMember, ImportDraft, Guest, Household, Table, Rule, InputRevision, SolveRun, PlanVersion and Assignment. Scope every record to an event. Store assignments as versioned rows and expose a version only after its rows are complete. Use guest IDs throughout so two people with the same name remain distinct.

## Prototype and demo sequence

**December 15–16 · Design only.** Ask a family host to name the wedding, generate its layout, then import a four-person household from a photo and add a request in their own words. Have them correct a misread name and confirm the linked rule in the preview. Walk a planner through setting up tables, handling a capacity conflict and reviewing a repair. Use paper or design-tool frames with the same names across screens. Ask an usher to find Nani's table on a phone. Record where each person hesitates and revise the labels. Keep planning work local and uncommitted.

**From December 17 · Build order.** Follow the [hackathon execution plan](#hackathon-execution-plan) below: solver first, then integration, then repair and publication. Benchmark the entire flow on the 400-person fixture before promising a response time.

**Demo fixture.** Start with 396 confirmations and 40 tables of ten usable places, including eight wheelchair positions occupied by eight guests. Give two grandparents required draught protection, separate the two uncles and oversubscribe preferred warm tables. Leave four ordinary places available. Publish v1, confirm four more guests, then compare and publish v2. Run a second variant with a ninth wheelchair request to show the capacity explanation and retained v1 or v2 roster.

**Acceptance checks.** All 400 confirmed guests appear exactly once in the feasible case. Every required separation, accommodation and lock holds. The change list matches the assignment differences between versions. A stale draft cannot replace a newer plan. A family contributor can update an RSVP, an usher can find the current table, and neither action exposes private notes to the usher. Measure runtime, movement count and missed preferences on several layouts, including a no-move repair and a repair requiring a move.

## Hackathon execution plan

Use this section to stay on track. If a task is not on it, it waits until after submission.

### Scope by priority

Finish every P0 item before starting a P1. P2 items wait until after submission.

| Feature | Priority |
|---|---|
| Constraint-based seating solver | P0 |
| Interactive wedding hall visualization | P0 |
| Last-minute RSVP replanning | P0 |
| Conflict detection and explanations | P0 |
| AWS deployment | P0 |
| Publishing and usher lookup | P1 |
| CSV guest import | P1 |
| AI-powered guest extraction | P2 |
| Advanced layout gestures | P2 |
| Full multi-user collaboration | P2 |

P2 items in the sections above (photo OCR, ring and sweep gestures, member roles) are deferred. The design stays as written so we can build them later.

### Ground rule: CI and tests ship with the feature

A feature is not done until it has tests and CI runs them. Do not leave testing for Day 4.

- **Unit tests** for solver constraints, the repair diff and layout logic.
- **Integration tests** for the solver Lambda handler and the Step Functions stages, using fixtures.
- **E2E tests** for the demo flow in a browser. Day 4 runs the full suite. It does not write it.
- CI runs on every push. A failing check blocks merge.

### Day-by-day targets

| Day | Theme | Done when | CI and tests added that day |
|---|---|---|---|
| 1 · Dec 17 | Core functionality | Local solver works. Each hard constraint has a test. A basic frontend renders mock data. A minimal AWS deployment passes a smoke test. | CI pipeline with lint and unit tests. A test for every hard constraint. AWS smoke test. |
| 2 · Dec 18 | Full integration | Frontend connected to the backend. AWS solver workflow runs. Guest and table management works. Seating arrangements are generated and displayed. | Integration tests for the solver Lambda and workflow. First E2E test: generate and display. |
| 3 · Dec 19 | Competitive advantage | RSVP replanning. Conflict explanations. 400-guest benchmark. Publishable seating plans. | Repair and infeasibility tests. Benchmark run in CI. E2E: publish, then replan. |
| 4 · Dec 20 | Submission | End-to-end testing. UI improvements. Architecture documentation. Three-minute demo video. Submit several hours before the deadline. | Full E2E suite green on the deployed URL. |

### Hard constraints that need tests on Day 1

Each guest is seated exactly once. Ordinary and wheelchair capacity hold per table. Required warmth, draught protection and accessible-route eligibility hold. Required companions share a table. Separated pairs never share a table. Locked placements stay fixed. A proven infeasible case returns an explanation, not a crash.

### Measurable results

Show numbers in the demo and the README, not only claims.

| Metric | Target |
|---|---|
| Guests supported | 400+ |
| Hard constraint violations | 0 |
| Duplicate guest assignments | 0 |
| Existing guests moved during repair | Minimize |
| Solver execution time | Measure and optimize |
| Infeasible scenarios | Clearly explained |

### Demo script

This uses the demo fixture above.

1. Generate seating for 396 guests.
2. Publish the arrangement.
3. Four unexpected guests confirm their attendance.
4. Recalculate the arrangement.
5. Visualize exactly which guests need to move.
6. Introduce an impossible wheelchair requirement and show the explanation while the published plan stays intact.

**Demo verification.** The recording fixture uses real solver output for generation, repair, and the blocked request. The CI benchmark runs these three cases and uploads solve timings, seating counts, rule violations, duplicate assignments, moves, and preference penalties in the `seatmap-benchmark` artifact. Run a smoke test against the deployed workflow before recording.

**Recording notes:** record at 1600 × 1000. The hero moment is "4 added · 1 existing guest moved": the camera zooms into T03 and T12 and the arrow shows the one guest who moves. Replan only creates a v2 preview, and publishing is a separate step.

## Constraint specification

`x[g,t] = 1` when guest `g` sits at table `t`. Tests and the checker use these IDs.

### Hard constraints (never broken; if they cannot all hold, explain why)

| ID | Rule | Model |
|---|---|---|
| H1 | Every guest gets exactly one table | `sum_t x[g,t] = 1` |
| H2 | Ordinary guests fit the table's ordinary seats | `sum of ordinary x[g,t] <= seats[t]` |
| H3 | Wheelchair users fit the table's wheelchair spaces | `sum of wheelchair x[g,t] <= spaces[t]` |
| H4 | Required warmth | `x[g,t] = 0` if the table is not warm |
| H5 | Required draught protection | `x[g,t] = 0` if the table is draughty |
| H6 | Required accessible route | `x[g,t] = 0` if the route is not accessible |
| H7 | Locked placement | `x[g,t] = 0` for every other table |
| H8 | Companions sit together | `x[a,t] = x[b,t]` |
| H9 | Separated pairs never share | `x[a,t] + x[b,t] <= 1` |

A table with no wheelchair spaces needs no separate rule for a wheelchair user. H3 already excludes it.

### Soft constraints (minimised as penalty points)

| ID | Preference | Penalty |
|---|---|---|
| S1 | Guest prefers a warm table | 1 if seated elsewhere |
| S2 | Household sits together | 1 per extra table used |

Repair adds a movement penalty on Day 3, weighted above the largest possible S1 + S2 total.

### Worked example

T1 is warm with 3 seats and 1 wheelchair space. T2 has 4 seats. Nani needs warmth, Dada sits with Nani, Arun and Dev are separated, Meera uses a wheelchair and Rohan prefers warmth. Nani, Dada, Meera and one of Arun or Dev fill T1, so Rohan sits at T2. The best possible penalty is 1.
