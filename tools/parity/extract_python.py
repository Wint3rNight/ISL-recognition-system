"""Runs the training path's MediaPipe over each clip's frames, in order, and saves the raw 258 numbers per frame as
legacy/<clip>.npy: pose 33 x (x, y, z, visibility), then the left hand 21 x (x, y, z), then the right hand; a part that
isn't found is zeros. Nothing is normalised here. It's mp.solutions.holistic with the settings in
ml/data_collection/prepare_include50.py.

(Python's newer tasks HolisticLandmarker in this MediaPipe version aborts with "The packet is empty" whatever its
options, so the newer implementation is measured in the browser only: browser/run.mjs.)

uv run python extract_python.py --frames ~/Datasets/INCLUDE/frames --out ~/Datasets/INCLUDE/features
"""

import argparse
import json
import time
from pathlib import Path

import cv2
import mediapipe as mp
import numpy as np

FEATURES = 258
HAND_START = {"left": 132, "right": 195}


def pack(pose, left, right) -> np.ndarray:
    """One frame's landmarks in the model's order. Each argument is a list of landmarks, or None."""
    out = np.zeros(FEATURES, np.float32)
    for i, lm in enumerate(pose or []):
        out[i * 4 : i * 4 + 4] = (lm.x, lm.y, lm.z, lm.visibility or 0.0)
    for side, hand in (("left", left), ("right", right)):
        for i, lm in enumerate(hand or []):
            start = HAND_START[side] + i * 3
            out[start : start + 3] = (lm.x, lm.y, lm.z)
    return out


def frames_of(folder: Path):
    for path in sorted(folder.glob("*.jpg")):
        yield cv2.cvtColor(cv2.imread(str(path)), cv2.COLOR_BGR2RGB)


def legacy(folder: Path) -> np.ndarray:
    # A fresh tracker per clip, as a live session starts. (The training script reused one per worker process, so its
    # first frames of a clip could still follow the previous clip; the effect is a frame or two.)
    rows = []
    with mp.solutions.holistic.Holistic(static_image_mode=False, model_complexity=1, min_detection_confidence=0.5, min_tracking_confidence=0.5) as holistic:
        for rgb in frames_of(folder):
            r = holistic.process(rgb)
            rows.append(pack(
                r.pose_landmarks.landmark if r.pose_landmarks else None,
                r.left_hand_landmarks.landmark if r.left_hand_landmarks else None,
                r.right_hand_landmarks.landmark if r.right_hand_landmarks else None,
            ))
    return np.stack(rows) if rows else np.zeros((0, FEATURES), np.float32)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--frames", type=Path, required=True, help="frames.py's output folder")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--only", nargs="*", help="Clip names to process (default: all)")
    args = parser.parse_args()

    clips = json.loads((args.frames / "manifest.json").read_text())["clips"]
    if args.only:
        clips = [c for c in clips if c["clip"] in args.only]
    (args.out / "legacy").mkdir(parents=True, exist_ok=True)
    for c in clips:
        if (args.out / "legacy" / f"{c['clip']}.npy").is_file():
            continue  # already done
        folder = args.frames / c["clip"]
        t0 = time.perf_counter()
        features = legacy(folder)
        np.save(args.out / "legacy" / f"{c['clip']}.npy", features)
        print(f"{c['clip']}: {len(features)} frames | {1000 * (time.perf_counter() - t0) / max(len(features), 1):.0f} ms/frame")


if __name__ == "__main__":
    main()
