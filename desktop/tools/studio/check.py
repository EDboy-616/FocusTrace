"""Check both 48-second exports and save inspection sheets under build/."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess as sp
import wave

import cv2 as cv
import numpy as np
from scipy.signal import correlate

BUILD = Path(__file__).resolve().parent / "build"
OUTPUT = BUILD / "output"
FFMPEG = os.getenv("FFMPEG") or "ffmpeg"
FPS, DURATION, RATE = 60, 48, 48000
TAPS = (1.5, 8, 15, 17.5, 22.5, 25.5, 30.5, 33.5, 38, 42.5)


def audio_check(path, dims, reference):
    # Decode the AAC and measure loudness in one pass. Use a split so that
    # the loudness meter sees stereo while the timing comparison uses mono.
    result = sp.run([
        FFMPEG, "-hide_banner", "-nostdin", "-nostats", "-xerror", "-i", str(path),
        "-filter_complex", "[0:a:0]asplit=2[pcm][meter];[meter]ebur128=peak=true:framelog=verbose,anullsink",
        "-map", "[pcm]", "-ac", "1", "-ar", str(RATE), "-f", "s16le", "pipe:1",
    ], capture_output=True)
    log = result.stderr.decode("utf-8", errors="replace")
    info = log.split("Stream mapping:")[0]
    if (result.returncode or "Duration: 00:00:48.00" not in info
            or not re.search(rf"Video: h264.*{dims}.*\b{FPS} fps", info)
            or not re.search(r"Audio: aac.*48000 Hz, stereo", info)):
        raise ValueError(f"Unexpected streams in {path.name}\n{log}")
    pcm = np.frombuffer(result.stdout, dtype="<i2").astype(float)
    # AAC encoders can pad the last packet by up to one AAC frame.
    if abs(len(pcm) - DURATION * RATE) >= 1024:
        raise ValueError(f"Unexpected audio sample count: {len(pcm)}")
    lags = []
    for t in TAPS:
        i = round(RATE * t)
        offsets = correlate(pcm[i-1600:i+8800], reference[i-800:i+8000], mode="valid")
        lags.append(int(offsets.argmax()) - 800)
    return {"audio": log[log.rfind("Summary:"):].strip(), "lagSamples": lags}


def sheet(frames, key, name):
    cols = 4 if key == "h" else 6
    rows = [np.hstack(frames[i:i+cols]) for i in range(0, len(frames), cols)]
    ok, data = cv.imencode(".jpg", np.vstack(rows))
    if not ok:
        raise RuntimeError("Could not encode inspection sheet")
    (BUILD / f"{key}-{name}.jpg").write_bytes(data.tobytes())


def inspect_frames(path, key):
    w, h = (320, 180) if key == "h" else (180, 320)
    cmd = [
        FFMPEG, "-loglevel", "error", "-nostdin", "-xerror", "-i", str(path),
        "-an", "-filter_threads", "2", "-vf", f"scale={w}:{h}:flags=area",
        "-fps_mode", "passthrough", "-f", "rawvideo", "-pix_fmt", "bgr24", "pipe:1",
    ]
    shots, fan, luma, changes, black, flat = [], [], [], [], [], []
    prev = None
    with sp.Popen(cmd, stdout=sp.PIPE) as proc:
        for i, buf in enumerate(iter(lambda: proc.stdout.read(w*h*3), b"")):
            frame = np.frombuffer(buf, dtype=np.uint8).reshape(h, w, 3)
            gray = cv.cvtColor(frame, cv.COLOR_BGR2GRAY)
            luma.append(float(gray.mean()))
            if gray.max() < 8:
                black.append(i)
            if gray.std() < 1.5:
                flat.append(i)
            if prev is not None:
                changes.append((float(cv.absdiff(frame, prev).mean()), i / FPS))
            prev = frame
            if i % FPS == 38:
                shots.append(frame)
            if 36 * FPS <= i < 42 * FPS and i % 15 == 2:
                fan.append(frame)
        if proc.wait() or len(luma) != DURATION * FPS:
            raise ValueError(f"Unexpected frame count for {path.name}: {len(luma)}")
    sheet(shots[:24], key, "part1")
    sheet(shots[24:], key, "part2")
    sheet(fan, key, "fan-check")
    step = np.abs(np.diff(luma))
    return {
        "frames": len(luma), "black": black, "flat": flat,
        "minLuma": min(luma), "maxLuma": max(luma),
        "maxLumaStep": float(step.max()), "maxLumaAt": (int(step.argmax()) + 1) / FPS,
        "unchanged": sum(x == 0 for x, _ in changes),
        "largestChanges": sorted(changes, reverse=True)[:20],
    }


def main():
    with wave.open(str(BUILD / "score.wav"), "rb") as wav:
        if (wav.getnchannels(), wav.getsampwidth(), wav.getframerate(), wav.getnframes()) != (
                2, 2, RATE, RATE * DURATION):
            raise ValueError("Expected 48 seconds of stereo 48 kHz / 16-bit PCM")
        reference = np.frombuffer(wav.readframes(wav.getnframes()), dtype="<i2").reshape(-1, 2).mean(1)
    hashes = {}
    for line in (OUTPUT / "SHA256SUMS.txt").read_text().splitlines():
        digest, name = line.split()
        hashes[name] = digest
    report = {}
    for key, ratio, dims in (("h", "16x9", "1920x1080"), ("v", "9x16", "1080x1920")):
        path = OUTPUT / f"HourInk-Studio-{ratio}-60fps.mp4"
        if hashlib.sha256(path.read_bytes()).hexdigest() != hashes.get(path.name):
            raise ValueError(f"SHA-256 mismatch: {path.name}")
        stats = audio_check(path, dims, reference)
        stats.update(inspect_frames(path, key))
        stats.update(dims=dims, duration=DURATION, fps=FPS)
        stats["ok"] = (not stats["black"] and not stats["flat"] and stats["maxLumaStep"] < 12
                       and max(map(abs, stats["lagSamples"])) < RATE // 1000)
        report[ratio] = stats
        print(ratio, stats["frames"], "frames, max luma step", round(stats["maxLumaStep"], 2),
              "audio lags (samples)", stats["lagSamples"], flush=True)
    (BUILD / "check.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    if not all(item["ok"] for item in report.values()):
        raise SystemExit("Frame or audio checks failed. See build/check.json")


if __name__ == "__main__":
    main()
