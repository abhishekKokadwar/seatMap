# SeatMap: what's real, what's left, what next (Dec 19)

## 1. Fake vs real: what a judge would actually touch

| Part | What it uses today | Real once deployed? | Shift needed |
|---|---|---|---|
| Signed-in app (events, guests, hall, rules, seating) | Real API: Cognito, API Gateway, Lambda, DynamoDB, Step Functions, solver Lambdas | Yes. There is no mock mode in the app | Deploy, then point `VITE_API_URL` and `VITE_COGNITO_CLIENT_ID` at the stack |
| "Read a photo of a list" | Real Claude on Bedrock via the reader Lambda | Yes, once Bedrock access is granted | Enable model access; one real photo test |
| Sample wedding button | Made-up guests (names, households, friend groups) | Solved for real by the AWS solver | None. It's input data, like a judge's own |
| `#/demo` walkthrough | A real solver run, recorded once and replayed (no AWS calls) | No, on purpose: it works even if AWS is down | Label it "recorded" if judges might mistake it for live |
| Benchmark charts | Generated weddings of 400–2,000 guests, solved by the real solver, checked by an independent checker | Yes, reproducible with `scripts/benchmark.py` | None |
| Tests | Fakes for Bedrock, S3, Step Functions and the browser API (`e2e/fakeAws.ts`) | Tests only, never shipped | Run `test_workflow_aws.py` (live tests) after deploying |

So: nothing a judge clicks is fake. The two gaps are that **nothing is deployed with the new code yet** and **there is no public URL** (F4).

## 2. Left undone (updated Dec 20, early morning)

Done overnight: one-click fixes, natural language and voice input with rules, the daily read allowance, hosting support in the template (`SiteOrigin`, `amplify.yml`), the reader quality check, families kept together on big weddings, and the lint warning. See HANDOFF.md.

1. **Deploy and live-check** in the team's AWS account (ap-south-1), following [docs/DEPLOY-CHECKLIST.md](docs/DEPLOY-CHECKLIST.md). Needs someone with AWS access.
2. **Host the site and create the judge login** (steps 3–4 of the checklist).
3. **Run the reader quality check** against real Bedrock (`python -m scripts.eval_reader`), and keep the scores for the writeup.
4. **Clash in `#/demo`**: Abhishek's call; the data is exported (`scenario.json` → `clash`).
5. **Stranger test**: two or three people outside the team plan a wedding without help. Fix the top three things they trip on.
6. **F8 live progress** and **F7 chair-level seating**: optional.

## 3. Direction, ranked by score per hour

Judges score idea, AWS use (shown in the video), design and usability, execution, and the video. Tests can't cover every case, so spend time where judges look:

| Rank | Work | Why it scores |
|---|---|---|
| 1 | Deploy, live tests, real photo, public URL and judge login | Execution and AWS. A broken live demo costs more than any feature adds |
| 2 | Robustness for judges' input: try ugly real lists (WhatsApp paste, Excel copy, blurred photo, 1,500 guests, an impossible hall) on the deployed app and fix what breaks | Execution. Judges type things we never tested |
| 3 | Demo moments: "Apply this fix" for clashes, photo → guests → seated hall in one flow, quality panel that reads in one glance | Idea and design. These are the 10 seconds people remember |
| 4 | UI polish inside Abhishek's styles (no new design system; reuse `card`, `rules`, `notice`, pills) | Design and usability |
| 5 | F8 live progress chart | Wow factor. It shows the parallel solvers working |
| 6 | Deeper constraints (sides of the family, age groups, chair-level F7) | Only after 1–5. Hard to show in two minutes |

## 4. Two-minute video script

The full script, with every word to say, captions and recording tips, is in [docs/VIDEO-SCRIPT.md](docs/VIDEO-SCRIPT.md).

