# Deploy checklist (about 45 minutes)

For whoever has access to the team's AWS account (region `ap-south-1`). Every step is in the
AWS console or a terminal with the AWS CLI, SAM CLI and Docker. Nothing here needs code changes.

## 1. Before deploying (console, 10 minutes)

- [ ] **Bedrock model access.** Bedrock console, Model access: request **Claude Opus 5.5** (photos) and
  **Claude Haiku 5.5** (typed and spoken lists). If either isn't approved in time, the reader
  falls back to Opus 4.8 and Haiku 4.5 on its own, which are open to every account.
- [ ] **Credits cover Bedrock?** Check the terms of the $25 credit. Some promotional credits exclude
  third-party models billed through AWS Marketplace.
- [ ] **Budget alert.** Billing, Budgets, create a $10 monthly cost budget with an email alert.

## 2. Deploy the backend (15 minutes)

```sh
cd solver
sam build
sam deploy --guided
```

Answers that matter (everything else can stay default):

| Parameter | Value |
|---|---|
| Stack name | `seatmap` |
| Region | `ap-south-1` |
| `SiteOrigin` | leave empty now; set it in step 4 once the site has an address |
| `ImportsPerDay` | `30` (each planner's daily guest-list reads; caps Bedrock spend) |
| `BedrockPhotoModel` / `BedrockTextModel` | defaults (Opus 5.5 / Haiku 5.5) |

Note the outputs `SeatingApiUrl`, `WebClientId` and `UserPoolId`.

Check it:

```sh
sam remote invoke SolverFunction --stack-name seatmap --event-file tests/data/worked_example.json
SEATMAP_STACK=seatmap .venv/Scripts/python -m pytest tests/test_workflow_aws.py
```

The first should print `"status": "optimal"`; the live tests should pass.

## 3. A login for judges (5 minutes)

Public sign-up is off. Create one user (choose the password yourself, at least 12 characters with
letters and numbers, and put it in the submission form, not in the repository):

```sh
aws cognito-idp admin-create-user --user-pool-id <UserPoolId> --username judge --message-action SUPPRESS
aws cognito-idp admin-set-user-password --user-pool-id <UserPoolId> --username judge --password '<choose one>' --permanent
```

## 4. Host the website (15 minutes)

1. In `frontend/`, create `.env.local` from `.env.example` with `VITE_API_URL=<SeatingApiUrl>` and
   `VITE_COGNITO_CLIENT_ID=<WebClientId>`, then `npm ci && npm run build`.
2. Amplify console, Create new app, **Deploy without Git**, drag in a zip of `frontend/dist`
   (zip the files inside `dist`, not the folder). Or connect the GitHub repository: `amplify.yml` at the
   repo root already builds `frontend/`; add the two `VITE_` values as environment variables.
3. Copy the site address (like `https://main.d1abc.amplifyapp.com`) and redeploy the backend so the
   API accepts it: `sam deploy --parameter-overrides SiteOrigin=https://main.d1abc.amplifyapp.com`
   (with the other parameters as before; `samconfig.toml` remembers them).
4. Add a rewrite in Amplify (Hosting, Rewrites and redirects) so deep links work:
   source `</^[^.]+$|\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json|webp)$)([^.]+$)/>`,
   target `/index.html`, type `200 (Rewrite)`.

## 5. Try it like a judge (10 minutes)

- [ ] Sign in as `judge` on the hosted site; create an event with the sample wedding.
- [ ] Guests, "Paste or upload a list": type *"Dadi needs a wheelchair and must sit with Meera Shah.
  Keep Vikram away from Rohan."*, press **Tidy this text**. Check the guests and rules found.
- [ ] Read one real photo of a handwritten list.
- [ ] Generate seating; open the Step Functions console and screenshot the run (four solvers in parallel).
- [ ] Make a clash on purpose (lock two guests to one table, then keep them apart), generate, and
  press a fix button.
- [ ] Check Billing the next day: Bedrock should be cents.
