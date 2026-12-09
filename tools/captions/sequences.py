"""Builds continuous signing from recorded clips and saves what the live stream would answer for it, so the caption
engine can be tuned and checked on realistic input without a camera.

Each sequence is 3 to 5 clips of different signs, back to back or with a short pause (hands down) between them, at 25
frames a second. The answers come from the service's own code (app/windows.py and the real model), one every 200 ms
over 2.4 s windows, exactly as /v1/stream would send them. Clips the model trained on and clips it didn't go into
separate sets: thresholds are tuned on the first and judged on the second.

cd model_service && uv run --extra model python ../tools/captions/sequences.py \
    --features ~/Datasets/INCLUDE/features/browser-legacy --frames ~/Datasets/INCLUDE/frames --out ~/Datasets/INCLUDE/captions
"""

import argparse
import json
import sys
from pathlib import Path

import numpy as np

SERVICE = Path(__file__).resolve().parents[2] / "model_service"
sys.path.insert(0, str(SERVICE))

from app.adapters.bilstm import BiLSTMRecognizer  # noqa: E402
from app.config import settings  # noqa: E402
from app.features import has_hands  # noqa: E402
from app.labels import clean_label  # noqa: E402
from app.windows import prepare, windows_over  # noqa: E402

FRAME_MS = 40.0
EDGE_MS = float(__import__("os").environ.get("EDGE_MS", "0")) or None  # shorter windows at a recording's start and end


def results_for(model, label_map: dict[int, str], frames: np.ndarray) -> list[dict]:
    """What the stream would answer for this recording, in its JSON shape."""
    times = np.arange(len(frames)) * FRAME_MS
    spans = list(windows_over(frames, times, settings.window_ms, settings.predict_every_ms, EDGE_MS))
    with_hands = [i for i, (_, _, raw) in enumerate(spans) if has_hands(raw)]
    probs = model.predict(np.stack([prepare(spans[i][2], times[(times >= spans[i][0]) & (times <= spans[i][1])]) for i in with_hands])) if with_hands else []
    by_window = dict(zip(with_hands, probs))
    out = []
    for i, (start, end, _) in enumerate(spans):
        window = {"start_ms": round(start), "end_ms": round(end)}
        if i not in by_window:
            out.append({"status": "no_hands", "candidates": [], "window": window})
            continue
        p = by_window[i]
        top = np.argsort(p)[::-1][: settings.top_k]
        candidates = [{"sign_id": label_map.get(int(k)), "label": clean_label(model.info.classes[int(k)]), "confidence": round(float(p[k]), 4)} for k in top]
        status = "ok" if candidates[0]["confidence"] >= settings.uncertain_below else "uncertain"
        out.append({"status": status, "candidates": candidates, "window": window})
    return out


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--features", type=Path, required=True, help="One source's keypoints (frames x 258 per clip)")
    parser.add_argument("--frames", type=Path, required=True, help="For manifest.json")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--count", type=int, default=60, help="Sequences per set")
    args = parser.parse_args()

    model = BiLSTMRecognizer(settings.model_path, settings.ml_dir, settings.model_name)
    label_map = {int(k): v for k, v in json.loads(settings.label_map_path.read_text()).items()}
    slug_of = {label: label_map.get(i) for i, label in enumerate(model.info.classes)}
    clips = json.loads((args.frames / "manifest.json").read_text())["clips"]
    rng = np.random.default_rng(1)
    args.out.mkdir(parents=True, exist_ok=True)
    for name, chosen in (("seen", [c for c in clips if c["seen"]]), ("unseen", [c for c in clips if not c["seen"]])):
        sequences = []
        for _ in range(args.count):
            picks, used = [], set()
            for c in rng.permutation(chosen):
                if c["label"] not in used:
                    picks.append(c)
                    used.add(c["label"])
                if len(picks) == rng.integers(3, 6):
                    break
            pause_ms = float(rng.choice([0, 0, 400, 800]))  # half the sequences run straight on
            parts = []
            for c in picks:
                keypoints = np.load(args.features / f"{c['clip']}.npy")
                parts.append(keypoints)
                if pause_ms:
                    rest = np.repeat(keypoints[-1:], int(pause_ms / FRAME_MS), axis=0)
                    rest[:, 132:] = 0  # hands down, out of view
                    parts.append(rest)
            frames = np.concatenate(parts)
            sequences.append({
                "signs": [slug_of[c["label"]] for c in picks],
                "clips": [c["clip"] for c in picks],
                "pause_ms": pause_ms,
                "results": results_for(model, label_map, frames),
            })
        path = args.out / f"{name}.json"
        path.write_text(json.dumps(sequences))
        print(f"{name}: {len(sequences)} sequences, {sum(len(s['signs']) for s in sequences)} signs, {sum(len(s['results']) for s in sequences)} answers -> {path}")


if __name__ == "__main__":
    main()
