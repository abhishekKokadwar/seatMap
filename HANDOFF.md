# Handoff (updated night of Dec 19–20)

The overnight work of Dec 19–20 was first written on `feat/social-objective` (PR abhishekKokadwar/seatMap#35, merged). It now sits on branch `feat/overnight-on-main`, on top of Abhishek's latest `main`, **not committed yet**: review it and commit in your own words. The deploy steps are in [docs/DEPLOY-CHECKLIST.md](docs/DEPLOY-CHECKLIST.md).

**Merged with `main` (Dec 20).** Both sides kept: Abhishek's deadline-bounded explanations, capacity recovery, replan impact, Gemini example and tighter Bedrock permission; our focused clash search, one-click fixes, natural language and voice, private S3 uploads and model fallbacks. Repeated names in a read list now stay separate guests (Abhishek's rule) and can't be used in rules until the planner picks one. `PortfolioSize` stays at Abhishek's default of 1 until parallel runs are tested on AWS.

## Where things stand

| Feature | State | Tested by |
|---|---|---|
| Social seating, quality panel, comparison with a simple planner | Done (night 1); families now kept together on big weddings (tonight) | pytest, vitest, Playwright |
| Explain impossible plans | Done; now **every** clash on events up to ~3,000 guest-table pairs gets checked fixes, including ones the quick pre-checks catch | pytest, incl. 30 generated clashes where every fix is re-solved |
| **One-click fixes** | New: the "can't all be met" card shows each checked fix as a button that applies it and seats again | vitest, Playwright |
| Reading guest lists with Claude on Bedrock | Opus 5.5 for photos, Haiku 5.5 for text, fallbacks Opus 4.8 / Haiku 4.5 only if access wasn't granted. **Not run against real Bedrock yet** | pytest with a fake model |
| **Natural language and voice** | New: type or speak sentences ("Dadi needs a wheelchair and must sit with Meera; keep Vikram away from Rohan"). Guests, firm rules and soft wishes come back for review, can point at guests already on the event, and an ambiguous name ("which Meera?") is asked about, never guessed | pytest, vitest, Playwright |
| Privacy | Lists and photos go through a private S3 bucket that forgets them in a day; Step Functions only sees a key | pytest |
| **Cost guard** | New: each planner gets 30 list reads a day (`ImportsPerDay`), then a clear message | pytest, Playwright |
| Parallel solving (4 seeds) | Built, not deployed | cfn-lint |
| Hosting | Template accepts the site's address (`SiteOrigin`); `amplify.yml` added; steps in the checklist | cfn-lint |
| Reader quality check | New `scripts/eval_reader.py`: 20 hard cases (WhatsApp, Hinglish, Excel, plus-ones, Devanagari, 120-name list), scores Haiku vs Opus. Costs about $0.05 (Haiku) / $2 (Opus) per run | pytest (dry run) |
| Clash in the `#/demo` walkthrough | Left for Abhishek: it's his scripted demo and he's reworking the UI. The data is ready in `scenario.json` → `clash` | |

## Checks run at the end

- `solver`: pytest **1,018 passed** after the merge (was 680), ruff check and format clean, cfn-lint clean. Live AWS tests (`test_workflow_aws.py`) not run.
- `frontend`: vitest **137 passed** after the merge (was 65), Playwright **35 of 36 passed** after the merge (was 16; `e2e/realSolver.spec.ts` runs the real solver behind the browser), `tsc -b` and oxlint clean (0 warnings). One unit test timed out once while the machine was busy with other runs, then passed three runs in a row; the same happened once on night 1. The one Playwright failure, `planner.spec.ts` "published v1 survives reload and four later confirmations" (Publish v3 stays disabled after the capacity retry), fails the same way on untouched `main`, so it is Abhishek's to look at.

## Robustness work tonight

- `tests/test_fuzz.py`: 60 random tight weddings (odd names, Devanagari, blank names, tangled rules), 200 broken payloads (wrong types, unknown ids, NaN, huge numbers, duplicates), 30 deliberate clashes. Each checks the solver never crashes, never returns a seating that breaks a rule, and that every fix it offers really works.
- Bugs it found, now fixed:
  - A guest whose name was blank or spaces showed up as a gap in explanations ("   must sit with Nani"); now shown by ID.
  - Clashes caught by the quick pre-checks (no warm table for a warm-only guest; a "together" chain across two locked tables; too few wheelchair spaces) had an explanation but no fixes. They now get checked fixes too.
  - "1 guests need…" now reads "1 guest needs…".
  - A 429 from the daily allowance showed as "SeatMap is busy"; now it shows the real reason.
- The live test `test_workflow_aws.py` was updated for the extra "Fix:" lines, so it won't fail after deploy.

## Deploy notes (from Abhishek's handoff, updated)

1. **Bedrock access.** Enable Claude Opus 5.5 and Haiku 5.5 in Bedrock model access for your region. The fallbacks are Opus 4.8 and Haiku 4.5. All four are template parameters (`BedrockPhotoModel`, `BedrockTextModel` and their `…FallbackModel`).
2. **Import permissions.** The role allows only `bedrock-mantle:CreateInference` on the default project in this account and region, limited to those four model IDs. Verify them against your regional deployment.
3. **`sam build` for the intake function** needs `anthropic[bedrock]` and `pydantic` from `solver/intake/requirements.txt` (no `SkipBuild` on that function).
4. **The Map state.** The inner task keeps the name `Solve seating`, so the live retry test can still target it.
5. **Solver memory.** `SolverMemory` defaults to 3008 MB. Raise it to 10240 only if the account's Lambda quota allows it.
6. **Parallel solvers.** `PortfolioSize` defaults to 1. Deploy with 4 once tested; the README and video describe the four-solver setup as an option, with costs for both.
7. **A real photo test.** After deploying, photograph a handwritten list and try "Read a photo of a list" in the Guests step's import dialog.

## Files changed tonight, grouped so each group can be one commit

You write the messages. Order keeps tests passing after each.

1. **Reader: model per input type, fallbacks, private uploads, daily allowance.** `solver/intake/intake.py` (model split, fallback), `solver/api/app.py`, `solver/template.yml` (bucket, IAM, parameters, TTL, CORS `SiteOrigin`), `solver/tests/test_intake.py`, `solver/tests/test_imports_api.py`.
2. **Natural language and voice: guests plus rules, reviewed before adding.** Same `intake.py` (rules, existing names, ambiguity in the prompt) and `app.py` (`known`), `frontend/src/lib/{links,links.test,voice}.ts`, `frontend/src/components/{PhotoReader,FoundLinks}.tsx`, `frontend/src/components/ImportDialog.tsx`, `frontend/src/lib/api.ts`, `frontend/src/pages/GuestsStep.tsx`, `frontend/e2e/{fakeAws,smarter.spec}.ts`, CSS block at the end of `index.css`.
3. **One-click fixes for clashes.** `frontend/src/lib/{fixes,fixes.test}.ts`, `frontend/src/components/ClashFixes.tsx`, `frontend/src/lib/event.ts` (`fixes` on the result), `frontend/src/pages/{SeatingStep,Workspace}.tsx`, CSS block.
4. **Solver: fixes for every clash (focused search, so a 400-guest clash gets proven fixes in under a second), clearer messages, families kept together.** `solver/seating/{model,explain,precheck,greedy}.py`, `solver/tests/{test_fuzz,test_greedy_families,test_workflow_aws}.py`, `docs/benchmarks/`.
5. **Reader quality check.** `solver/scripts/eval_reader.py`, `solver/intake/eval_cases.json`, `solver/tests/test_eval_reader.py`.
6. **Deploy and docs.** `README.md` (rewritten for judges), `docs/development.md` (Abhishek's developer guide, plus source layout and workflow sections), `docs/readme/hall.png` and `solver/scripts/hall_picture.py`, `amplify.yml`, `docs/DEPLOY-CHECKLIST.md`, `ROADMAP.md`, `HANDOFF.md`, and the lint fix in `frontend/src/lib/readList.test.ts`.

Groups 1 and 2 share `intake.py` and `app.py`, so either commit them together or use `git add -p`.

## Edits inside Abhishek's files (all small)

| File | Change |
|---|---|
| `components/ImportDialog.tsx` | Passes existing names to the reader, shows `<FoundLinks>` in the preview, `onImport(guests, links)` |
| `pages/GuestsStep.tsx` | Import handler also applies the rules found (`withLinks`), one line |
| `pages/SeatingStep.tsx` | `Run.blocked` carries `fixes`; `Blocked` hides "Fix:" lines when buttons show them and renders `<ClashFixes>`; `addGuests` accepts links |
| `pages/Workspace.tsx` | Passes `result.fixes` into the blocked state, one line |
| `lib/api.ts` | A 429 with a reason shows the reason, one line |
| `lib/event.ts` | `fixes?` on `SolverResult` |
| `index.css` | Two new blocks at the end; nothing of his restyled |

His tests are untouched, and all of them pass.

## Where to pick up

1. Review the diff and commit in your words; push to the PR.
2. Deploy with [docs/DEPLOY-CHECKLIST.md](docs/DEPLOY-CHECKLIST.md) (Bedrock access, budget alert, `sam deploy`, judge login, Amplify, `SiteOrigin`).
3. Run `python -m scripts.eval_reader --only hinglish-rule-to-existing-guest ambiguous-name` first (a few cents), then the full run, and keep the scores for the writeup.
4. Record the video with the script in [ROADMAP.md](ROADMAP.md). The natural-language sentence and a one-click fix are the two new demo moments.
5. Ask Abhishek whether he wants the clash in `#/demo`.

## Benchmark (20 s per run, independent checker, lower is better)

See `docs/benchmarks/results.md` and the two charts (regenerated tonight).

| Guests | Guests with nobody they know (simple → SeatMap) | Extra tables used by families | Weighted penalty | Hard rule violations |
|---|---|---|---|---|
| 400 | 54 → **0** | 57 → **3** | 1522 → 658 (−57%) | 0 / 0 |
| 1,000 | 136 → **0** | 144 → **6** | 3912 → 1790 (−54%) | 0 / 0 |
| 2,000 | 293 → **5** | 298 → **22** | 8108 → 3714 (−54%) | 0 / 0 |

Last night's caveat is gone: SeatMap now splits far fewer families than the simple planner at every size (it used to split more at 2,000). The fix was in the starting plan: each family is seated as one unit when a table can take it whole.
