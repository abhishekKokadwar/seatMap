# Video kit

How the demo video was made: https://youtu.be/k4ZrdilElWs

It's a walkthrough of the real site, recorded with Playwright, with our own voice on top. Recordings, voice files and renders stay on our computer (see `.gitignore`).

## 1. Record the site

From `frontend`:

```powershell
npx playwright test -c playwright.video.config.ts
```

This saves a `.webm` and a `.marks.json` for each part (intro, reader, tour, clash, rsvp, finale) in `video/recordings`. The marks are the moments the cuts and zooms line up with.

The AWS console part was recorded separately with `frontend/e2e/video/awsConsole.mjs` after a real Step Functions run, with the account details blurred.

## 2. Voice

Put one recording per scene in `video/recordings/voice` as `scene1.wav` to `scene7.wav`. The script is in [docs/VIDEO-SCRIPT.md](../docs/VIDEO-SCRIPT.md).

## 3. Build

From this folder:

```powershell
..\solver\.venv\Scripts\python kit\walk.py
```

`walkthrough.json` says which parts of which recording go in each scene, how fast they play, and where the camera zooms. Each scene is stretched or sped up to fit its voice. To rebuild only some scenes: `kit\walk.py 1 3`.

The result is `build\seatmap-walkthrough.mp4`.
