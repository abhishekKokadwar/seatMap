# Overnight build handoff (Dec 18–19)

Branch: `feat/social-objective` (from `main` @ 4599b15). **Nothing is committed or pushed.** Everything below is in the working tree for you to review and commit in your own words.

## Where things stand

| Plan item | State | Tested by |
|---|---|---|
| F1 Social seating (nobody alone, friends together, avoid pairs) | Done: solver, API, "Who knows whom" card, quality panel | pytest, vitest, Playwright |
| F2 Explain impossible plans (minimal conflict + verified fixes) | Done: solver and API. Abhishek's existing "can't all be met" card already shows the messages | pytest (incl. 40 random minimality checks) |
| F3 Read a guest list from a photo or messy text (Claude on Amazon Bedrock) | Built, **not run against real Bedrock yet** | pytest with a fake model, Playwright with a fake API |
| F5 Simple-planner baseline, synthetic weddings, benchmark charts | Done | pytest; charts in `docs/benchmarks/` |
| F6 Parallel solving (Step Functions Map over seeds) + pick best | Built, **not deployed yet** | cfn-lint; the JSONata expressions were checked locally with the `jsonata` package |
| U1 First run, plain words | Abhishek already had the sample wedding and empty state. Added: sample includes friend groups, a three-step line, clearer waiting text, button labels that don't clash | Playwright |
| F4 Hosting, F7 chair seating, F8 live progress | Not started | |

Checks run at the end, all passing:

- `solver`: `pytest` (680 passed, live AWS tests in `test_workflow_aws.py` not run), `ruff check`, `ruff format`, `cfn-lint template.yml`
- `frontend`: `vitest` (65 passed), `playwright test` (16 passed), `tsc -b`, `oxlint`
- `python -m scripts.export_demo` passed 3 runs out of 3 with friend groups added (1 move, minimum proven)

## Before you deploy: things I could not verify

1. **Bedrock access.** In the AWS console, enable Claude Opus 5.5 (`anthropic.claude-opus-5-5`) in Bedrock model access for your region. The fallback model is `anthropic.claude-opus-4-8`; both are template parameters (`BedrockModel`, `BedrockFallbackModel`).
2. **The Bedrock IAM action.** `ImportFunction` allows `bedrock-mantle:*` and `bedrock:InvokeModel` on `*`. I couldn't confirm the exact action name for the Mantle endpoint. If the first photo read fails with AccessDenied, the CloudWatch log will name the action; narrow the policy to it.
3. **`sam build` for the intake function.** It needs `anthropic[bedrock]` and `pydantic` from `solver/intake/requirements.txt` (SAM installs them; no `SkipBuild` on that function).
4. **The Map state.** The inner task keeps the name `Solve seating`, so the live retry test can still target it. If `TestState` can't reach a state inside a Map, change that test to test the Map state instead.
5. **Solver memory.** `SolverMemory` defaults to 3008 MB. Raise it to 10240 only if the account's Lambda memory quota allows it.
6. **Privacy note for the writeup.** A photo goes through the import workflow's input, so Step Functions keeps it in execution history (90 days for Standard workflows). That's fine for a demo. For real use, put the photo in S3 with a short lifecycle rule and pass only its key.
7. **A real photo test.** After deploying, photograph a handwritten list and try "Read a photo of a list" in the Guests step's import dialog.

## What changed, grouped so each group can be one commit

You write the messages. Suggested groups, in an order that keeps tests passing after each:

1. **Social seating objective (F1, solver).** `solver/api/seatmap_core/{domain,input,check}.py`, `solver/seating/{domain,check,model,repair}.py`, `solver/handler.py`, `tests/test_social.py`, updated `tests/test_bruteforce.py`, `test_repair.py`, `test_fallback.py`.
2. **Fast search for big weddings.** `solver/seating/greedy.py`, `solver/seating/lns.py`, `tests/test_search.py`.
3. **Explain impossible plans (F2).** `solver/seating/explain.py`, `tests/test_explain.py`, `tests/test_infeasible.py`.
4. **Benchmark (F5).** `solver/seating/generate.py`, `solver/scripts/benchmark.py`, `tests/test_generate.py`, `docs/benchmarks/`.
5. **Demo fixture with friend groups and a clash.** `solver/seating/fixtures.py`, `solver/scripts/export_demo.py`, `frontend/src/demo/scenario.{json,ts}`, `frontend/src/lib/sample.ts`.
6. **Frontend: who knows whom and the quality panel.** `frontend/src/components/{Relations,Quality}.tsx`, `Quality.test.tsx`, `frontend/src/lib/{event,relations.test}.ts`, small insertions in `pages/RulesStep.tsx`, `pages/SeatingStep.tsx`, `pages/Workspace.tsx`, `pages/Events.tsx`.
7. **Read guest lists with Claude on Bedrock (F3).** `solver/intake/`, `solver/api/app.py`, `tests/test_intake.py`, `tests/test_imports_api.py`, `solver/pyproject.toml`, `solver/requirements-dev.txt`, `frontend/src/components/PhotoReader.tsx`, `frontend/src/lib/{api,readList,readList.test}.ts`, one line in `components/ImportDialog.tsx`, CSS at the end of `index.css`, `frontend/e2e/{fakeAws,smarter.spec}.ts`.
8. **Parallel solving (F6) and the import workflow in the template.** `solver/template.yml`, the seed in `solver/seating/model.py` and `solver/handler.py`, the seed tests at the end of `tests/test_search.py`.
9. **Plan and handoff.** `HACKATHON-WIN-PLAN.md`, `HANDOFF.md`.

Groups 1, 2 and 3 touch the same solver files (`model.py` especially), so splitting them exactly needs `git add -p`. Committing 1 to 3 as one "solver" commit is fine.

## How Abhishek's UI was kept

- New features are new components (`Relations`, `Quality`, `PhotoReader`) that reuse his classes (`card`, `rule-form`, `rules`, `checks`, `pills`, `file`, `warn-text`, `form-error`).
- Insertions into his pages are one or two lines each. Text changed in only two places: the waiting message and an extra line in the empty state.
- New CSS is one block at the end of `index.css`. Nothing of his was restyled.
- His existing e2e and unit tests were not edited; the two that first failed caught real label clashes in my components, which I fixed in my code.
- No overlap with PR #24 (`SeatingStep.tsx` changes there are in the compare view; mine are in `Result` and `Solving`). Expect a trivial merge.

## Where to pick up

1. Review the diff, commit in your words, push the branch, open a PR.
2. Deploy (`sam build && sam deploy`) after the Bedrock and quota checks above.
3. Run the live tests and one real photo import.
4. F4 hosting (Amplify) so judges get a URL.
5. Stranger test (U1), then the demo video following §10 of the plan.
6. Optional: show the `clash` from `scenario.json` and the quality panel in the `#/demo` walkthrough. The data is exported; the demo UI doesn't use it yet.

## Benchmark (20 s budget, independent checker, lower is better)

See `docs/benchmarks/results.md` and the two charts. Summary filled in below.

| Guests | Guests with nobody they know (simple → SeatMap) | Weighted penalty (simple → SeatMap) | Hard rule violations |
|---|---|---|---|
| 400 | 54 → 2 | 1522 → 748 (−51%) | 0 / 0 |
| 1,000 | 136 → 14 | 3912 → 2242 (−43%) | 0 / 0 |
| 2,000 | 293 → 56 | 8108 → 5191 (−36%) | 0 / 0 |

One honest caveat for the video: at 2,000 guests SeatMap splits *more* families than the simple planner (382 vs 298 extra tables), because the default weights value "nobody alone" and friendships above keeping households at one table. Raise the `household` weight if you'd rather lead with families. The proven bound is weak at these sizes (0 or none), so the quality panel only says "Proven" when the gap is actually 0.
