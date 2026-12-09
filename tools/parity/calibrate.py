"""Tests whether a simple correction can map the browser's landmarks onto the training path's: one straight-line fit
(value = a x browser value + b) per number of the 258, learned from frames where both found that part. Each clip is
corrected with a fit learned from the other clips only (cross-validation by clip), and the result is saved as a new
source, <features>/<source>-calibrated/, for compare.py to score like any other.

uv run python calibrate.py --features ~/Datasets/INCLUDE/features --frames ~/Datasets/INCLUDE/frames --source browser-cpu
"""

import argparse
import json
from pathlib import Path

import numpy as np

PARTS = [np.arange(0, 132), np.arange(132, 195), np.arange(195, 258)]  # pose, left hand, right hand


def fit(pairs: list[tuple[np.ndarray, np.ndarray]]) -> tuple[np.ndarray, np.ndarray]:
    """Least-squares a and b for each of the 258 numbers, on frames where both sources found the part."""
    a, b = np.ones(258, np.float32), np.zeros(258, np.float32)
    for cols in PARTS:
        xs, ys = [], []
        for browser, legacy in pairs:
            both = np.any(browser[:, cols] != 0, axis=1) & np.any(legacy[:, cols] != 0, axis=1)
            xs.append(browser[both][:, cols])
            ys.append(legacy[both][:, cols])
        x, y = np.concatenate(xs), np.concatenate(ys)
        if len(x) < 10:
            continue
        for k, col in enumerate(cols):
            design = np.stack([x[:, k], np.ones(len(x))], axis=1)
            (a[col], b[col]), *_ = np.linalg.lstsq(design, y[:, k], rcond=None)
    return a, b


def apply(browser: np.ndarray, a: np.ndarray, b: np.ndarray) -> np.ndarray:
    """Corrects the parts that were found; a part that wasn't stays zeros, as the model expects."""
    out = browser.copy()
    for cols in PARTS:
        found = np.any(browser[:, cols] != 0, axis=1)
        out[np.ix_(found, cols)] = browser[np.ix_(found, cols)] * a[cols] + b[cols]
    return out


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--features", type=Path, required=True)
    parser.add_argument("--frames", type=Path, required=True)
    parser.add_argument("--source", default="browser-cpu")
    parser.add_argument("--folds", type=int, default=5)
    parser.add_argument("--by", choices=["clip", "sign"], default="clip",
                        help="clip: each clip is corrected with a fit from other clips; sign: from other signs only (stricter)")
    args = parser.parse_args()

    manifest = json.loads((args.frames / "manifest.json").read_text())["clips"]
    sign_of = {c["clip"]: c["label"] for c in manifest}
    clips = [c["clip"] for c in manifest]
    clips = [c for c in clips if (args.features / args.source / f"{c}.npy").is_file() and (args.features / "legacy" / f"{c}.npy").is_file()]
    data = {}
    for c in clips:
        browser, legacy = np.load(args.features / args.source / f"{c}.npy"), np.load(args.features / "legacy" / f"{c}.npy")
        n = min(len(browser), len(legacy))
        data[c] = (browser[:n], legacy[:n])
    out = args.features / (f"{args.source}-calibrated" if args.by == "clip" else f"{args.source}-calibrated-other-signs")
    out.mkdir(exist_ok=True)
    if args.by == "clip":
        order = np.random.default_rng(0).permutation(len(clips))
        groups = [{clips[i] for i in order[fold :: args.folds]} for fold in range(args.folds)]
    else:
        groups = [{c for c in clips if sign_of[c] == sign} for sign in sorted({sign_of[c] for c in clips})]
    for held in groups:
        a, b = fit([data[c] for c in clips if c not in held])
        for c in held:
            np.save(out / f"{c}.npy", apply(data[c][0], a, b))
    print(f"{len(clips)} clips corrected in {len(groups)} groups (by {args.by}) -> {out}")


if __name__ == "__main__":
    main()
