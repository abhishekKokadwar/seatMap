"""Assemble the walkthrough video from screen recordings of the real site.

    python kit/walk.py            -> build/seatmap-walkthrough.mp4

No slides: every frame is the site itself. walkthrough.json lists each scene's parts: a stretch
of a recording (by the moments saved in recordings/<name>.marks.json), how fast it plays (speed
ramps in and out smoothly), and where to zoom (eased in and out). Each scene gets a heading.

Your voice: put recordings/voice/scene1.(wav|m4a|mp3) ... scene7 and build again. Each starts
with its scene; a scene holds its last frame if your voice runs longer than the footage.
"""

from __future__ import annotations

import itertools
import json
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
REC = ROOT / "recordings"
BUILD = ROOT / "build" / "walk"
W, H, FPS = 1920, 1080, 25
SRC_W, SRC_H = 1536, 864  # the recorded page
EASE = 1.0  # seconds to zoom in or out
PUSH = 0.93  # while holding a zoom, drift in to this share of the width, so it never sits still
FADE = 0.25
ACCENT = (178, 58, 80)


def run(*args: str) -> None:
    subprocess.run(["ffmpeg", "-v", "error", "-y", *args], check=True)


def length(path: Path) -> float:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
        capture_output=True, text=True, check=True,
    )
    return float(out.stdout.strip())


def marks(name: str) -> dict:
    return json.loads((REC / f"{name}.marks.json").read_text())


def moment(value: float | str, m: dict) -> float:
    """Seconds, or a saved moment like "seated", "seated+1.5" or "clash-0.3"."""
    if isinstance(value, (int, float)):
        return float(value)
    for sign in "+-":
        if sign in value:
            name, offset = value.split(sign)
            return m[name.strip()] + (1 if sign == "+" else -1) * float(offset)
    return m[value.strip()]


def rect(focus: str | list, m: dict) -> list[float]:
    """A zoom target as [centre x, centre y, width] in page pixels. 'box:name' uses a saved box."""
    if isinstance(focus, str):
        name, _, pad = focus.removeprefix("box:").partition("@")
        x, y, w, h = m["boxes"][name]
        width = max(w, h * 16 / 9) * (float(pad) if pad else 1.25)
        return [x + w / 2, y + h / 2, min(width, SRC_W)]
    x, y, w = focus[:3]
    return [x, y, w] if len(focus) == 3 else [x + w / 2, y + focus[3] / 2, max(w, focus[3] * 16 / 9)]


FULL = [SRC_W / 2, SRC_H / 2, SRC_W]


def framing(keys: list[tuple[float, list[float]]], t: float) -> list[float]:
    """Where the camera is at time t: smoothstep between key frames."""
    for (t0, a), (t1, b) in itertools.pairwise(keys):
        if t <= t1:
            p = min(max((t - t0) / max(t1 - t0, 1e-3), 0.0), 1.0)
            e = p * p * (3 - 2 * p)
            return [x + (y - x) * e for x, y in zip(a, b, strict=True)]
    return keys[-1][1]


def camera(src: Path, out: Path, keys: list[tuple[float, list[float]]], hold: float,
           overlay: Image.Image | None, overlay_until: float) -> None:
    """Re-film a clip with a moving camera: crop each frame (sub-pixel) and scale it to 1080p."""
    pad = f"tpad=stop_mode=clone:stop_duration={hold}," if hold else ""
    reader = subprocess.Popen(
        ["ffmpeg", "-v", "error", "-i", str(src), "-vf", f"{pad}fps={FPS},format=rgb24",
         "-f", "rawvideo", "-"], stdout=subprocess.PIPE)
    writer = subprocess.Popen(
        ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
         "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-crf", "16", "-preset", "medium",
         "-pix_fmt", "yuv420p", str(out)], stdin=subprocess.PIPE)
    size = SRC_W * SRC_H * 3
    n = 0
    while True:
        data = reader.stdout.read(size)
        if len(data) < size:
            break
        frame = Image.frombytes("RGB", (SRC_W, SRC_H), data)
        cx, cy, w = framing(keys, n / FPS)
        h = w * 9 / 16
        x0 = min(max(cx - w / 2, 0), SRC_W - w)
        y0 = min(max(cy - h / 2, 0), SRC_H - h)
        shot = frame.resize((W, H), Image.LANCZOS, box=(x0, y0, x0 + w, y0 + h))
        if overlay and 0.4 <= n / FPS <= overlay_until:
            shot.paste(overlay, (0, 0), overlay)
        writer.stdin.write(shot.tobytes())
        n += 1
    reader.wait()
    writer.stdin.close()
    writer.wait()


def pieces(a: float, b: float, speed: float) -> list[tuple[float, float, float]]:
    """Split a fast stretch so it speeds up and slows down gradually instead of jumping."""
    if speed <= 1.3 or b - a < 2:
        return [(a, b, speed)]
    ramp = min((b - a) * 0.15, 1.2 * speed)
    steps = [1 + (speed - 1) * f for f in (0.3, 0.65)]
    r = ramp / 2
    return [
        (a, a + r, steps[0]), (a + r, a + ramp, steps[1]),
        (a + ramp, b - ramp, speed),
        (b - ramp, b - r, steps[1]), (b - r, b, steps[0]),
    ]


def badge(speed: float, out: Path) -> Path:
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    f = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", 30)
    text = f"▶▶  {round(speed)}×"
    box = d.textbbox((0, 0), text, font=f)
    w, h = box[2] - box[0] + 40, box[3] - box[1] + 22
    d.rounded_rectangle([W - w - 40, 40, W - 40, 40 + h], radius=h // 2, fill=(20, 20, 28, 170))
    d.text((W - w - 20, 40 + 11 - box[1]), text, font=f, fill="white")
    img.save(out)
    return out


def part(p: dict, out: Path) -> float:
    """Cut, speed up and zoom one stretch of a recording; returns its length."""
    m = marks(p["rec"])
    src = REC / f"{p['rec']}.webm"
    a, b = moment(p["from"], m), moment(p["to"], m)
    speed = p.get("speed", 1.0)
    raw = []
    for i, (x, y, s) in enumerate(pieces(a, b, speed)):
        piece = out.with_name(f"{out.stem}_{i}.mp4")
        run("-ss", f"{x:.3f}", "-to", f"{y:.3f}", "-i", str(src), "-an",
            "-vf", f"setpts=(PTS-STARTPTS)/{s},fps={FPS}", "-c:v", "libx264", "-crf", "12",
            "-preset", "veryfast", str(piece))
        raw.append(piece)
    joined = out.with_name(f"{out.stem}_raw.mp4")
    lst = out.with_name(f"{out.stem}.txt")
    lst.write_text("".join(f"file '{r.name}'\n" for r in raw))
    run("-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", str(joined))
    hold = p.get("hold", 0)
    seconds = length(joined) + hold
    keys = [(0.0, FULL), (seconds, FULL)]
    if "focus" in p:
        target = rect(p["focus"], m)
        start = rect(p["focus_from"], m) if "focus_from" in p else FULL
        end = FULL if p.get("ease_out", True) else target
        e = min(EASE, seconds / 3)
        closer = [target[0], target[1], target[2] * PUSH]
        keys = [(0.0, start), (e, target), (seconds - e, closer),
                (seconds, closer if end == target else end)]
    elif "drift" in p:  # a slow push-in or pull-out across the whole part
        keys = [(0.0, rect(p["drift"][0], m)), (seconds, rect(p["drift"][1], m))]
    over = None
    if speed >= 2:
        over = Image.open(badge(speed, out.with_name(f"{out.stem}_badge.png"))).convert("RGBA")
    camera(joined, out, keys, hold, over, seconds - 0.4)
    return seconds


def heading(text: str, out: Path, tag: str | None = None, footer: str | None = None) -> Path:
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    f = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", 40)
    box = d.textbbox((0, 0), text, font=f)
    w, h = box[2] - box[0] + 64, box[3] - box[1] + 34
    x, y = 48, H - h - 48
    d.rounded_rectangle([x, y, x + w, y + h], radius=16, fill=(255, 255, 255, 240),
                        outline=(230, 222, 214, 255), width=2)
    d.rounded_rectangle([x, y, x + 10, y + h], radius=5, fill=ACCENT + (255,))
    d.text((x + 36, y + 17 - box[1]), text, font=f, fill=(32, 28, 36))
    if tag:
        t = ImageFont.truetype("C:/Windows/Fonts/segoeui.ttf", 26)
        tb = d.textbbox((0, 0), tag, font=t)
        tw, th = tb[2] - tb[0] + 36, tb[3] - tb[1] + 20
        d.rounded_rectangle([x, y - th - 14, x + tw, y - 14], radius=th // 2, fill=(20, 20, 28, 190))
        d.text((x + 18, y - th - 14 + 10 - tb[1]), tag, font=t, fill="white")
    if footer:
        t = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", 34)
        tb = d.textbbox((0, 0), footer, font=t)
        tw, th = tb[2] - tb[0] + 56, tb[3] - tb[1] + 30
        fx = W - tw - 48
        d.rounded_rectangle([fx, H - th - 48, W - 48, H - 48], radius=th // 2, fill=ACCENT + (245,))
        d.text((fx + 28, H - th - 48 + 15 - tb[1]), footer, font=t, fill="white")
    img.save(out)
    return out


LEAD, TAIL = 0.3, 0.35  # silence before and after your voice in each scene


def natural(p: dict) -> float:
    """How long a part lasts on screen with its current speed and hold."""
    m = marks(p["rec"])
    a, b = moment(p["from"], m), moment(p["to"], m)
    return sum((y - x) / s for x, y, s in pieces(a, b, p.get("speed", 1.0))) + p.get("hold", 0)


def fit(parts: list[dict], target: float) -> list[dict]:
    """Re-time a scene to last `target` seconds: fast parts play faster or slower (never below
    normal speed), and any time still left over becomes extra holds on the zoomed moments."""
    def timed(f: float) -> list[dict]:
        # normal-speed parts may play up to 1.5x when a scene must be shorter
        calm = min(1.5, f**0.25) if f > 1 else 1.0
        return [p if p.get("fixed") else
                {**p, "speed": round(max(1.0, p["speed"] * f), 2)} if p.get("speed", 1) > 1.05
                else {**p, "speed": calm} for p in parts]

    lo, hi = 0.05, 8.0
    for _ in range(40):
        mid = (lo * hi) ** 0.5
        if sum(natural(p) for p in timed(mid)) > target:
            lo = mid
        else:
            hi = mid
    out = timed(hi)
    spare = target - sum(natural(p) for p in out)
    if spare > 0.05:
        still = [i for i, p in enumerate(out) if "focus" in p or "drift" in p] or [len(out) - 1]
        for i in still:
            out[i] = {**out[i], "hold": out[i].get("hold", 0) + spare / len(still)}
    return out


def voice(n: int) -> Path | None:
    for ext in ("wav", "m4a", "mp3", "aac", "ogg", "webm"):
        f = REC / "voice" / f"scene{n}.{ext}"
        if f.exists():
            return f
    return None


def scene(n: int, s: dict) -> tuple[Path, float, Path | None]:
    files, total = [], 0.0
    said = voice(n)
    parts = fit(s["parts"], LEAD + length(said) + TAIL + s.get("extra", 0)) if said else s["parts"]
    for i, p in enumerate(parts):
        f = BUILD / f"s{n}_p{i}.mp4"
        total += part(p, f)
        files.append(f)
    lst = BUILD / f"s{n}.txt"
    lst.write_text("".join(f"file '{f.name}'\n" for f in files))
    joined = BUILD / f"s{n}_joined.mp4"
    run("-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", str(joined))
    extra = max(0.0, LEAD + length(said) + TAIL + s.get("extra", 0) - total) if said else 0.0
    total += extra
    over = heading(s["heading"], BUILD / f"s{n}_heading.png", s.get("tag"))
    inputs = ["-i", str(joined), "-loop", "1", "-t", f"{total:.3f}", "-i", str(over)]
    chain = (f"[0:v]tpad=stop_mode=clone:stop_duration={extra:.3f}[v];"
             f"[1:v]format=rgba,fade=in:st=0.3:d=0.4:alpha=1[h];[v][h]overlay=shortest=1[o]")
    if s.get("footer"):
        foot = heading(s["heading"], BUILD / f"s{n}_footer.png", s.get("tag"), s["footer"])
        inputs += ["-loop", "1", "-t", f"{total:.3f}", "-i", str(foot)]
        chain += (f";[2:v]format=rgba,fade=in:st={max(total - s.get('footer_seconds', 6), 0):.2f}"
                  f":d=0.6:alpha=1[f];[o][f]overlay=shortest=1[o]")
    chain += (f";[o]fade=in:st=0:d={FADE}:color=white,"
              f"fade=out:st={total - FADE:.3f}:d={FADE}:color=white,format=yuv420p[out]")
    out = BUILD / f"scene{n}.mp4"
    run(*inputs, "-filter_complex", chain, "-map", "[out]", "-r", str(FPS), "-c:v", "libx264",
        "-crf", "16", "-preset", "medium", "-t", f"{total:.3f}", str(out))
    return out, total, said


def main() -> None:
    BUILD.mkdir(parents=True, exist_ok=True)
    plan = json.loads((ROOT / "walkthrough.json").read_text(encoding="utf-8"))
    only = {int(a) for a in sys.argv[1:] if a.isdigit()}
    built, start = [], 0.0
    print(f"{'scene':<8}{'starts':>8}{'length':>8}  voice")
    for n, s in enumerate(plan["scenes"], 1):
        if only and n not in only and (BUILD / f"scene{n}.mp4").exists():
            out, said = BUILD / f"scene{n}.mp4", voice(n)  # reuse the scene built last time
            seconds = length(out)
        else:
            out, seconds, said = scene(n, s)
        built.append((out, start, said))
        print(f"scene{n:<3}{start:>7.1f}s{seconds:>7.1f}s  {said.name if said else '-'}")
        start += seconds
    lst = BUILD / "all.txt"
    lst.write_text("".join(f"file '{o.name}'\n" for o, _, _ in built))
    video = BUILD / "video.mp4"
    run("-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", str(video))
    final = ROOT / "build" / "seatmap-walkthrough.mp4"
    voices = [(said, t) for _, t, said in built if said]
    if voices:
        args = ["-i", str(video)]
        mix = []
        for i, (said, t) in enumerate(voices, 1):
            args += ["-i", str(said)]
            mix.append(f"[{i}:a]adelay={int((t + LEAD) * 1000)}:all=1[a{i}]")
        labels = "".join(f"[a{i}]" for i in range(1, len(voices) + 1))
        mix.append(f"{labels}amix=inputs={len(voices)}:normalize=0,loudnorm=I=-16:TP=-1.5[a]")
        run(*args, "-filter_complex", ";".join(mix), "-map", "0:v", "-map", "[a]",
            "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", str(final))
    else:
        run("-i", str(video), "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-map", "0:v",
            "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-shortest", str(final))
    m, s = divmod(start, 60)
    print(f"\nTotal {int(m)}:{s:04.1f}  ->  {final}")


if __name__ == "__main__":
    main()
