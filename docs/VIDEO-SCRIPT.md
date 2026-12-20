# SeatMap demo video: walkthrough script

A walkthrough of the real site, in your own voice. No slides. Record each scene as its own clip and drop it in `video/recordings/` as `scene1.mp4` … `scene7.mp4`. Talk while you click; pauses and retakes are fine, they get cut.

**Target:** about 2:40 in total (the limit is 3:00). The spoken part is about 320 words, roughly 2:10 to 2:25, which leaves room for the clicking.

**What makes SeatMap different, and where each one is shown.** Every one is pointed at on screen, not just said:

| What only SeatMap does | Scene |
|---|---|
| Understands a spoken Hinglish sentence, and reads handwriting from a photo | 2 |
| **Never guesses a name**: with ten Meeras, it asks | 2 |
| Puts **nobody alone at a table of strangers** first, and compares itself with a simple planner | 4 |
| Names **only the rules that clash**, and **re-solves the whole wedding with each fix** before offering it | 5 |
| Late RSVPs move the **fewest guests, with the minimum proven**, while ushers keep the published plan | 6 |

## Before you record

1. **The live site must run the new code.** Scenes 2 and 5 use features that are only on the branch `feat/overnight-on-main`: reading spoken or pasted lists with Claude, and the one-click fix buttons. Merge it, deploy the stack (`sam deploy`) and the site, and try each scene once before recording.
2. Check the deployed stack reads lists with **Bedrock, not Gemini**.
3. Have a **photo of a short handwritten guest list** (4–5 fictional names) ready on the computer.
4. Browser at **125% zoom**, 1920×1080, notifications off, mouse slow.
5. Use **a fresh sample wedding** for scenes 1, 2 and 5 (press **Try the sample wedding** again). Scenes 3 and 4 continue scene 1's wedding. Scene 6 uses the guided demo.
6. Speak calmly. Short sentences. If you stumble, pause and say the sentence again.

---

## Scene 1: The problem (≈ 20 s)

**Heading:** `400 guests · 40 tables`

**On screen:** the sign-in page → sign in → **Try the sample wedding** → the hall with its 40 tables → the **Guests** step, scroll the list a little.

**Say:**
> Four hundred guests, forty tables. Dadi needs a wheelchair and wants to sit with Meera. Vikram and Rohan must stay apart. Every family wants to sit together. In a spreadsheet, someone always ends up alone. This is SeatMap.

---

## Scene 2: Just tell it (≈ 40 s)

**Heading:** `Claude on Amazon Bedrock`

**On screen:**
1. Guests step → **Paste or upload a list** → **Read a photo of a list** → choose your handwritten photo. Hold 2 seconds on the names Claude read, then clear the box.
2. Press **Speak the list** and say the Hinglish sentence below. Press **Stop listening**.
3. Press **Tidy this text** and wait for Claude.
4. Point the mouse at: Dadi with her wheelchair need, then **Rules and wishes found** with Vikram Chopra kept apart from Rohan Verma.
5. **Stop on the question about which Meera.** Hold the mouse on it for a full sentence. This is the moment to slow down.
6. Press **Add**.

**Say:**
> A photo of a handwritten list? Claude reads it. Or I just say it.
>
> *(into the mic, as the planner)* "Dadi bhi aa rahi hai, unko wheelchair chahiye, aur unko Meera ke saath bithana hai. Keep Vikram Chopra away from Rohan Verma."
>
> Claude on Amazon Bedrock turns that into a guest, a wheelchair need and a rule. And notice: with ten Meeras here, it doesn't guess. It asks. Nothing is added until I check.

⚠ Claude's exact wording can change from run to run. Describe what's on your screen.

---

## Scene 3: Seating everyone, on AWS (≈ 25 s)

**Heading:** `Step Functions · Lambda · OR-Tools`

**On screen:**
1. Scene 1's wedding → **Seating** step → **Generate seating**. Wait for the hall to fill: 396 / 396.
2. Switch to the AWS console → **Step Functions** → the seating state machine → the execution that just ran → its graph.

**Say:**
> Now, seating. Four hundred people can be seated in more than ten to the power of six hundred ways. When I press Generate, AWS Step Functions runs our OR-Tools solver on Lambda, and a separate checker re-verifies every rule. Here's that run in the AWS console.

⚠ Only if the stack is deployed with `PortfolioSize=4` and the graph shows four iterations, add: "It runs four solvers in parallel and keeps the best."

---

## Scene 4: Nobody sits alone (≈ 25 s)

**Heading:** `Nobody alone among strangers`

**On screen:** back in the app, the **Everyone has a seat** panel. **Point at the line "… guests have nobody they know at their table"**. Then **Compare with simple planner** → hold on the table.

**Say:**
> Every rule is met. And SeatMap's first goal: nobody alone at a table of strangers. On our four-hundred-guest benchmark, a simple planner leaves fifty-four people alone. SeatMap leaves none. It even compares itself with a simple planner on this wedding.

⚠ The 54 → none figure is the benchmark wedding, not the sample on screen; the line says so. On the sample (99% full), the panel shows a few guests alone; that's fine, the comparison table shows SeatMap still beats the simple planner there. Don't read numbers off the screen unless they're on your recording.

---

## Scene 5: When rules clash (≈ 30 s)

**Heading:** `Clashing rules, one-click fixes`

**On screen:** a fresh sample wedding.
1. **Guests** step: add guest **Savitri Sharma (Dadi)**, family **Sharma**.
2. **Rules** step: **Sit together**, Savitri Sharma (Dadi) and Shanti Sharma. **Keep apart**, Savitri Sharma (Dadi) and Vikram Chopra.
3. **Table locks**: lock **Shanti Sharma** to T03, then **Vikram Chopra** to T03.
4. **Seating** step → **Generate seating**. The "These needs can't all be met" card appears with three fix buttons.
5. Point at the reasons. Then **point at the line "Any one of these fixes it, checked by the solver"** and slowly past the three buttons.
6. Press **Unlock Shanti Sharma from T03, then seat again**. Everyone is seated.

**Say:**
> Sometimes wishes clash. Dadi must sit with her sister Shanti, and away from Vikram. But Shanti and Vikram are both locked to table three. Instead of "no solution", SeatMap names the exact clash, and re-solves the whole wedding with each fix before offering it. One click, and everyone's seated.

Tip: add the rules before you start talking, or talk over them; the rule-adding part gets sped up.

---

## Scene 6: Late RSVPs (≈ 25 s)

**Heading:** `Late RSVPs · minimum moves, proven`

**On screen:** the **guided demo**, which runs a saved real solver result: open `seatmap-tau.vercel.app/#/demo` (no sign-in).
1. **Generate seating** → **Publish v1**.
2. **Receive late RSVP**: four Sharmas confirm.
3. **Replan**. Hold on the highlighted change: Rohan moves from T03 to T12, and **Minimum moves proven**.
4. **Publish v2**.

**Say:**
> Then four relatives confirm late, and Dadi must join her sister at a full table. SeatMap moves just one guest, Rohan, and proves that zero moves was impossible. Ushers keep the published plan until I approve.

⚠ Say once, or keep on screen, that this is the guided demo. It replays a real solver run, so the result is real, but it isn't live.

---

## Scene 7: Built on AWS (≈ 25 s)

**Heading:** `Serverless on AWS`

**On screen:** AWS console → **CloudFormation** → the SeatMap stack → **Resources**, scrolling slowly. Then back to the app's seated hall to finish.

**Say:**
> It's all serverless on AWS: Cognito, API Gateway, Lambda, Step Functions, DynamoDB, a private S3 bucket that deletes lists once they're read, and Bedrock for Claude. Seating a whole wedding costs well under one rupee in compute. SeatMap: a place for every guest.

**Last heading (on the final shot):** `seatmap-tau.vercel.app · github.com/abhishekKokadwar/seatMap`

---

## After recording

Put the seven clips in `video/recordings/` and say so. I'll cut the waiting time, zoom in where text is small, add the headings, check the total is under 3:00, and send you the video.
