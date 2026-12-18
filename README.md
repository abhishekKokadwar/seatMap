# SeatMap

Constraint-optimised wedding seating. SeatMap seats 400+ guests with zero rule violations, explains impossible requests in plain words, and replans late RSVPs while moving as few seated guests as possible.

Built for AWS Bharat Builds Winter Hacks. Project plan, constraint IDs and day targets: [WEDDING-SEATING-PLAN.md](WEDDING-SEATING-PLAN.md).

## How the engine works

1. **Validate**: reject malformed input, such as rules that name unknown guests.
2. **Precheck**: catch common impossible cases early, such as more wheelchair users than wheelchair spaces, and explain them.
3. **Solve**: OR-Tools CP-SAT finds a seating that meets every hard rule (H1-H9), then spends the remaining time lowering preference penalties (S1-S2).
4. **Check**: an independent validator that shares no code with the solver re-checks the result.

## Layout

| Path | Contents |
|---|---|
| `solver/seating/domain.py` | Guests, tables, rules and input validation |
| `solver/seating/precheck.py` | Plain-English reasons for common impossible inputs |
| `solver/seating/model.py` | OR-Tools CP-SAT model |
| `solver/seating/check.py` | Independent validator and penalty score |
| `solver/seating/fixtures.py` | 396-guest demo event |
| `solver/tests/` | Constraint, brute-force, infeasibility, fallback, handler and scale tests |
| `solver/handler.py`, `solver/Dockerfile` | AWS Lambda entry point and container image |
| `solver/api/` | HTTP API: stores events, starts the workflow and returns its result |
| `solver/template.yml` | AWS SAM template: solver and API functions, sign-in, Step Functions workflow, events and plans tables |
| `solver/scripts/export_demo.py` | Writes the frontend demo scenario from solver output |
| `frontend/` | Vite + React app: events, hall setup, guest list, rules and seating. `#/demo` plays a recorded example without signing in |

## Develop

Needs Python 3.12 and [uv](https://docs.astral.sh/uv/).

```sh
cd solver
uv venv --python 3.12 .venv
uv pip install --python .venv -r requirements-dev.txt
.venv/Scripts/ruff check .      # .venv/bin/ on Linux and macOS
.venv/Scripts/python -m pytest
```

### Frontend

Needs Node 24.

```sh
cd frontend
npm ci
cp .env.example .env.local   # then fill in the stack outputs
npm run dev        # http://localhost:5173
npm test           # unit and component tests
npx playwright install chromium && npm run e2e
```

The browser tests answer sign-in and API calls themselves (`e2e/fakeAws.ts`), so they need no AWS account.

## Workflow on AWS

Step Functions runs the solver and decides what happens to the result:

1. **Solve seating** calls the solver function, retrying transient AWS errors.
2. **Seating found?** checks the status.
3. **Save plan** writes a valid seating to DynamoDB, or **Explain why not** returns the reasons and saves nothing.

The input is the solver's JSON plus an `event_id`.

A solve takes longer than a web request should, so the HTTP API starts a run and the client polls for the result:

| Request | Response |
|---|---|
| `POST /seatings` with the workflow input | `202 {"id": "..."}` |
| `GET /seatings/{id}` | `{"state": "running"}`, `{"state": "done", "result": {...}}` or `{"state": "failed"}` |
| `GET /events` | Your events, summarised |
| `GET /events/{id}` | `{"rev": 3, "event": {...}}` |
| `PUT /events/{id}` with `{"rev": 3, "event": {...}}` | `{"rev": 4}`, or `409` if someone saved after revision 3. Use `rev` 0 for a new event |
| `DELETE /events/{id}` | `{}` |

Every request needs a Cognito access token (`Authorization: Bearer ...`); without one the API returns 401. Public sign-up is off, so an admin creates each user. Each user sees only their own events. The API also limits request rate, event size and solve time.

## Deploy

Needs Docker running, the [AWS SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html) and AWS credentials (`aws configure`).

```sh
cd solver
sam build
sam local invoke SolverFunction -e tests/data/worked_example.json   # run it locally first
sam deploy --guided                                                 # stack: seatmap, region: ap-south-1
sam remote invoke SolverFunction --stack-name seatmap --event-file tests/data/worked_example.json
```

Both invokes should return `"status": "optimal"` with `"penalty": 1`. `sam logs --stack-name seatmap` shows the function's logs, and `sam delete --stack-name seatmap` removes the deployment.

Test the deployed workflow. CI runs these tests on `main` with a short-lived AWS login (`LiveTestRole`, whose ARN is the repository secret `AWS_LIVE_TEST_ROLE`). They test whatever is deployed, so after a deploy rerun them from the Actions tab or locally:

```sh
SEATMAP_STACK=seatmap .venv/Scripts/python -m pytest tests/test_workflow_aws.py
```


### Optional Bedrock import

Set `VITE_BEDROCK_IMPORT=true` at frontend build time only after a live import returns the expected guests and needs. The default keeps photo reading and text cleanup hidden. Pasted rows and CSV uploads work locally either way. This switch controls visibility only. API authorization still applies.
