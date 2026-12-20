# Developing SeatMap

[Overview](../README.md) · [Technical report](SeatMap-report.pdf) · [CI configuration](../.github/workflows/ci.yml)

Commands below use PowerShell. Start each section in the repository root. On macOS or Linux replace `.venv/Scripts/` with `.venv/bin/` and activate with `source .venv/bin/activate`.

## Browser development

Use Node.js 24 and the committed lockfile.

```powershell
cd frontend
npm ci
npm run dev
```

Open [the guided wedding](http://localhost:5173/#/demo). This route uses a checked-in scenario. Use it to review the UI independently of AWS. The event workspace requires the signed-in setup below.

```powershell
cd frontend
npm run lint
npm test
npm run build
npx playwright install chromium
npm run e2e
```

The browser tests build the app and serve a preview. [The browser harness](../frontend/e2e/fakeAws.ts) intercepts authentication and API calls. Run the AWS smoke test separately to verify the deployed path.

## Solver development

Install Python 3.12 and [uv](https://docs.astral.sh/uv/). The seeded environment includes pip for the SAM build.

```powershell
cd solver
uv venv --python 3.12 --seed .venv
uv pip install --python .venv -r requirements-dev.txt
.venv/Scripts/ruff check .
.venv/Scripts/ruff format --check .
.venv/Scripts/python -m pytest
```

Read [the worked example](../solver/tests/data/worked_example.json) first. The hard rules force Rohan to take a cooler seat. The expected optimum is one missed preference.

| Question | Source |
| --- | --- |
| How are CSV rows parsed? | [Import logic](../frontend/src/lib/importGuests.ts) and [review dialog](../frontend/src/components/ImportDialog.tsx) |
| What makes a draft stale? | [Event document](../frontend/src/lib/eventDoc.ts) and [workspace](../frontend/src/pages/Workspace.tsx) |
| How do maps show changes? | [Seating screen](../frontend/src/pages/SeatingStep.tsx), [plan helpers](../frontend/src/lib/plan.ts) and [SVG hall](../frontend/src/components/Hall.tsx) |
| What is accepted and checked? | [Domain](../solver/api/seatmap_core/domain.py), [input](../solver/api/seatmap_core/input.py) and [checker](../solver/api/seatmap_core/check.py) |
| Where are decisions made? | [Generation](../solver/seating/model.py), [repair](../solver/seating/repair.py) and [conflict analysis](../solver/seating/explain.py) |
| Where are permissions and persistence handled? | [SAM template](../solver/template.yml), [API router](../solver/api/app.py) and [event storage](../solver/api/events.py) |

## Reproduce the wedding

Start a new, empty event. The [CSV files](01-guests-396.csv) contain fictional guests. Every upload appends rows. Review namesakes before accepting an import.

1. Set 40 step-free tables. Give T01–T08 nine ordinary seats and one wheelchair space each. Give T09–T40 ten ordinary seats each. Mark T01–T15 warm and T35–T40 draughty. Verify 392 ordinary seats and eight wheelchair spaces.
2. Add [396 guests](01-guests-396.csv) through **Guests → Paste or upload a list**. Check eight wheelchair users. In Rules, separate Raj Mehta and Vikram Mehta and lock Shanti Sharma to T03. CSV does not carry these rules.
3. Generate, review and publish. Download the usher CSV. Add [four late arrivals](02-late-rsvp-4.csv) via **Late RSVP**. Require Savitri Sharma (Dadi) to sit with Shanti Sharma. Select **Replan & Compare**.
4. Inspect the actual diff. Download the published roster again before publishing. It should still match v1. Publish v2 and verify the new names appear.
5. Add [Harish Kapoor](03-wheelchair-request-1.csv). The ninth wheelchair request exceeds eight spaces. Confirm ushers still get the 400-person roster. Only add a wheelchair space if the venue can provide it.

The [scenario exporter](../solver/scripts/export_demo.py) groups four vacancies at T12 for a repeatable demonstration. A live generation can distribute vacancies differently. Use the reported movement count and proof status for that run.

## Reproduce the measurements

Write new data outside the tracked fixtures. The second command runs the separate social benchmark and can take over a minute.

```powershell
cd solver
.venv/Scripts/python -m scripts.export_demo "$env:TEMP/scenario.json" "$env:TEMP/repair.json"
.venv/Scripts/python -m scripts.benchmark "$env:TEMP/seatmap-results" --sizes 400 1000 2000 --budget 20 --seed 0
```

Compare the first output with [the archived repair metrics](benchmarks/repair-ci.json) and the second with [social benchmark results](benchmarks/results.md). Time-bounded search can produce different valid assignments. Check coverage, duplicates, violations and proof status before comparing times.

## Source layout

| Path | Contents |
|---|---|
| `solver/seating/domain.py` | Guests, tables, rules and input validation |
| `solver/seating/precheck.py` | Plain-English reasons for common impossible inputs |
| `solver/seating/greedy.py` | Fast starting seatings; keeps families together on big weddings |
| `solver/seating/model.py` | OR-Tools CP-SAT model and the time-boxed search |
| `solver/seating/explain.py` | Names the clashing rules and checks each fix before offering it |
| `solver/seating/repair.py` | Late RSVPs with the fewest moves |
| `solver/api/seatmap_core/check.py` | Independent validator and penalty score |
| `solver/intake/` | Guest-list reader: Claude on Bedrock (or the opt-in Gemini example), lists passed through a private S3 bucket |
| `solver/tests/` | Constraint, brute-force, fuzz, infeasibility, fallback, handler and scale tests |
| `solver/template.yml` | AWS SAM template: functions, sign-in, Step Functions workflows, tables and the import bucket |
| `solver/scripts/` | Demo export, benchmark, README hall picture, reader quality check |
| `frontend/` | Vite + React app. `#/demo` plays a recorded example without signing in |

## Workflow on AWS

1. **Search in parallel** is a Map state that runs `PortfolioSize` solver Lambdas (default 1, up to 8), each with a different seed. **Pick best** keeps the lowest score and combines their proof bounds.
2. **Seating found?** checks the status.
3. **Save plan** writes a valid seating to DynamoDB, or **Explain why not** returns the clashing rules and checked fixes and saves nothing.

Guest lists and photos for the reader go to a private S3 bucket. The reader deletes each one once read, and a one-day lifecycle rule removes anything left over, so Step Functions history only ever holds a key.

## Deploy the backend

Use a dedicated AWS identity, AWS CLI, SAM CLI and a running Docker engine. Deployment provisions billable resources. Check the target account and region locally. Run each command only after the previous one succeeds.

```powershell
cd solver
.\.venv\Scripts\Activate.ps1
aws sts get-caller-identity
docker info
sam validate --lint
sam build
sam local invoke SolverFunction -e tests/data/worked_example.json
sam deploy --guided
```

Use a unique stack name for a new environment. The example below assumes `seatmap` in `ap-south-1`. Review the change set, IAM changes and image repository before accepting. Future deployments can reuse `sam deploy` after a successful build. Keep local deployment settings private.

```powershell
cd solver
sam remote invoke SolverFunction --stack-name seatmap --event-file tests/data/worked_example.json
$env:SEATMAP_STACK = 'seatmap'
.venv/Scripts/python -m pytest tests/test_workflow_aws.py
Remove-Item Env:SEATMAP_STACK
```

Both direct invocations should return `optimal` with penalty 1. The workflow test exercises deployed resources. CI uses the configured `AWS_LIVE_TEST_ROLE` for its live job. When troubleshooting, match the run ID to the Step Functions execution and check the result payload. A successful execution can report a blocked seating.

### Connect the signed-in frontend

Copy `frontend/.env.example` to `frontend/.env.local` for a new setup. Use the stack outputs `SeatingApiUrl` and `WebClientId` for `VITE_API_URL` and `VITE_COGNITO_CLIENT_ID`. Set `VITE_AWS_REGION` if different from Mumbai. Create a test user through the Cognito administrator and restart Vite. Configure the same public values before building the hosted frontend. All `VITE_` values are visible to browsers.

### HTTP contract

Send a Cognito bearer token. Event and execution lookups are scoped to the caller.

| Request | Behavior |
| --- | --- |
| `GET /events` and `GET /events/{id}` | List summaries or fetch one event and its revision. |
| `PUT /events/{id}` | Send `{rev, event}` with revision zero for creation. On HTTP 409 reload and reconcile edits. |
| `DELETE /events/{id}` | Remove the event. Export necessary records beforehand. |
| `POST /seatings` | Receive HTTP 202 and an ID. For repair send the event reference and base version. The API loads prior assignments itself. |
| `GET /seatings/{id}` | Poll for running, done or failed. Inspect the solver status inside a completed result. |
| `POST /events/{id}/published` | Validate and conditionally publish the saved seating. Refresh after a version conflict. |
| `GET /events/{id}/published` | Retrieve the live snapshot for lookup and export. |
| `POST /imports` and `GET /imports/{id}` | Optional extraction job and result. Review proposed guests before adding them. |

Live extraction requires a configured provider and matching UI feature flag. Check model permissions for Bedrock. Gemini requires a server-side secret and provider configuration. Never place provider keys in frontend settings. CSV and the guided tour work without either model.
