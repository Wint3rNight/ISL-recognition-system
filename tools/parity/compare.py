"""Compares the landmark extractors against the training path (legacy) and runs the real model over each one's output.
Runs in model_service's environment, so it uses the service's normalisation and model loading:

cd model_service && uv run --extra model python ../tools/parity/compare.py \
    --features ~/Datasets/INCLUDE/features --frames ~/Datasets/INCLUDE/frames

Two ways of feeding the model, both through the service's own window code (model_service/app/windows.py):
  whole clip: normalise every frame, then resample the clip to 30 frames (how the training data was made)
  live: windows covering the last N frames' worth of time, every 200 ms, each normalised and resampled (the stream)
The clips are 25 frames a second, so frame k is at 40 k ms.
"""

import argparse
import json
import sys
from collections import Counter
from pathlib import Path

import numpy as np

SERVICE = Path(__file__).resolve().parents[2] / "model_service"
sys.path.insert(0, str(SERVICE))

from app.adapters.bilstm import BiLSTMRecognizer  # noqa: E402
from app.config import settings  # noqa: E402
from app.features import normalise_shoulders  # noqa: E402
from app.windows import prepare, windows_over  # noqa: E402

POSE_XYZ = np.array([i * 4 + k for i in range(33) for k in range(3)])
VISIBILITY = np.arange(33) * 4 + 3
HANDS = {"left": np.arange(132, 195), "right": np.arange(195, 258)}
SEQUENCE, STRIDE, ACCEPT = 30, 5, 0.80


def present(raw: np.ndarray, columns: np.ndarray) -> np.ndarray:
    return np.any(raw[:, columns] != 0.0, axis=1)


def landmark_report(ref: np.ndarray, other: np.ndarray) -> dict:
    """Differences in shoulder widths, after the same normalisation, on frames where both found the part."""
    n = min(len(ref), len(other))
    ref, other = ref[:n], other[:n]
    a, b = normalise_shoulders(ref), normalise_shoulders(other)
    both_pose = present(ref, POSE_XYZ) & present(other, POSE_XYZ)
    report = {
        "pose": float(np.mean(np.abs(a[both_pose][:, POSE_XYZ] - b[both_pose][:, POSE_XYZ]))) if both_pose.any() else None,
        "visibility": float(np.mean(np.abs(a[both_pose][:, VISIBILITY] - b[both_pose][:, VISIBILITY]))) if both_pose.any() else None,
    }
    for side, cols in HANDS.items():
        in_ref, in_other = present(ref, cols), present(other, cols)
        both = in_ref & in_other
        report[f"{side}_agree"] = float(np.mean(in_ref == in_other))
        report[f"{side}_only_ref"] = int(np.sum(in_ref & ~in_other))
        report[f"{side}_only_other"] = int(np.sum(~in_ref & in_other))
        report[side] = float(np.mean(np.abs(a[both][:, cols] - b[both][:, cols]))) if both.any() else None
        # the same hand compared against the other side: if this is smaller, the two extractors swap left and right
        opposite = HANDS["right" if side == "left" else "left"]
        both_swapped = in_ref & present(other, opposite)
        report[f"{side}_vs_swapped"] = float(np.mean(np.abs(a[both_swapped][:, cols] - b[both_swapped][:, opposite]))) if both_swapped.any() else None
    return report


def caption(windows_top: list[int], windows_conf: list[float]) -> int | None:
    """The first word a simple caption engine would accept: the same top guess, at least 80% sure, two windows running."""
    for i in range(1, len(windows_top)):
        if windows_top[i] == windows_top[i - 1] and windows_conf[i] >= ACCEPT and windows_conf[i - 1] >= ACCEPT:
            return windows_top[i]
    return None


def times_of(raw: np.ndarray) -> np.ndarray:
    return np.arange(len(raw)) * 40.0


def whole_clip(model, raw: np.ndarray) -> int:
    """The model's top guess for a whole clip fed the training way."""
    return int(model.predict(prepare(raw, times_of(raw))[None])[0].argmax())


def live_windows(model, raw: np.ndarray, span: int) -> tuple[list[int], list[float]]:
    """Top guess and confidence for each live window covering `span` frames' worth of time, one every 200 ms."""
    times = times_of(raw)
    spans = list(windows_over(raw, times, span * 40.0, 200.0))
    p = model.predict(np.stack([prepare(frames, times[(times >= start) & (times <= end)]) for start, end, frames in spans]))
    return p.argmax(axis=1).tolist(), p.max(axis=1).tolist()


def live_vote(model, raw: np.ndarray, span: int) -> int | None:
    """The sign the live windows point to: each window votes for its top guess, weighted by how sure it is. (Live
    confidences run low, often 0.2 to 0.5 even when right, so a fixed cut-off throws good windows away; the caption
    engine sets its own thresholds.)"""
    top, conf = live_windows(model, raw, span)
    votes = Counter()
    for t, c in zip(top, conf):
        votes[t] += c
    return votes.most_common(1)[0][0] if votes else None


def model_report(model, index_of: dict[str, int], folder: Path, clips: list[dict], span: int = SEQUENCE) -> tuple[str | None, dict[str, int]]:
    """Accuracy of one source's landmarks, fed the training way and the live way. `span` is how many raw frames a live
    window covers, resampled to the model's 30. Returns a line for the report and each clip's top guess (whole
    clip)."""

    whole_ok = top5_ok = best_ok = caption_ok = caption_none = vote_ok = windows_ok = windows_n = done = 0
    picks: dict[str, int] = {}
    for c in clips:
        path = folder / f"{c['clip']}.npy"
        if not path.is_file():
            continue
        done += 1
        raw = np.load(path)
        truth = index_of[c["label"]]
        # whole clip, the training way
        probs = model.predict(prepare(raw, times_of(raw))[None])[0]
        order = np.argsort(probs)[::-1]
        picks[c["clip"]] = int(order[0])
        whole_ok += order[0] == truth
        top5_ok += truth in order[:5]
        # live windows, the stream's way
        top, conf = live_windows(model, raw, span)
        windows_ok += sum(t == truth for t in top)
        windows_n += len(top)
        best_ok += truth in top
        word = caption(top, conf)
        caption_none += word is None
        caption_ok += word == truth
        vote_ok += live_vote(model, raw, span) == truth
    if not done:
        return None, picks
    pct = lambda k: f"{100 * k / done:.0f}%"  # noqa: E731
    return (f"({done} clips): whole clip top-1 {pct(whole_ok)}, top-5 {pct(top5_ok)} | live: windows right "
            f"{100 * windows_ok / max(windows_n, 1):.0f}%, some window right {pct(best_ok)}, vote {pct(vote_ok)}, "
            f"caption engine right {pct(caption_ok)} (no word at all {pct(caption_none)})"), picks


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--features", type=Path, required=True)
    parser.add_argument("--frames", type=Path, required=True, help="frames.py's folder, for manifest.json")
    parser.add_argument("--reference", default="legacy")
    parser.add_argument("--spans", type=int, nargs="*", default=[], help="Also try live windows covering these many raw frames")
    args = parser.parse_args()

    clips = json.loads((args.frames / "manifest.json").read_text())["clips"]
    sources = sorted(d.name for d in args.features.iterdir() if d.is_dir())
    model = BiLSTMRecognizer(settings.model_path, settings.ml_dir, settings.model_name)
    index_of = {label: i for i, label in enumerate(model.info.classes)}

    missing = sorted({c["label"] for c in clips if c["label"] not in index_of})
    if missing:
        print("labels the model doesn't have (skipped):", missing)
    clips = [c for c in clips if c["label"] in index_of]

    print(f"\n{len(clips)} clips, {len({c['label'] for c in clips})} signs, sources: {', '.join(sources)}")
    print("\n## Landmarks against", args.reference, "(mean absolute difference in shoulder widths; agree = same hand found or not)")
    for source in sources:
        if source == args.reference:
            continue
        reports = []
        for c in clips:
            ref_path, other_path = args.features / args.reference / f"{c['clip']}.npy", args.features / source / f"{c['clip']}.npy"
            if ref_path.is_file() and other_path.is_file():
                reports.append(landmark_report(np.load(ref_path), np.load(other_path)))
        if not reports:
            continue
        mean = lambda key: np.mean([r[key] for r in reports if r[key] is not None])  # noqa: E731
        total = lambda key: sum(r[key] for r in reports)  # noqa: E731
        print(f"- {source}: pose {mean('pose'):.4f}, visibility {mean('visibility'):.3f}, "
              f"left hand {mean('left'):.4f} (vs swapped {mean('left_vs_swapped'):.3f}), right hand {mean('right'):.4f} (vs swapped {mean('right_vs_swapped'):.3f}); "
              f"hands agree {100 * mean('left_agree'):.1f}% / {100 * mean('right_agree'):.1f}% of frames "
              f"(left only in {args.reference} {total('left_only_ref')}, only in {source} {total('left_only_other')}; "
              f"right {total('right_only_ref')} / {total('right_only_other')})")

    print("\n## The model on each source")
    tops: dict[str, dict[str, int]] = {}
    unseen = [c for c in clips if not c.get("seen")]
    for group, chosen in (("all clips", clips), ("only clips the model never trained on", unseen)):
        print(f"\n### {group}")
        for source in sources:
            line, picks = model_report(model, index_of, args.features / source, chosen)
            if line:
                print(f"- {source} {line}")
            if group == "all clips":
                tops[source] = picks

    for span in args.spans:
        print(f"\n### live windows covering {span} frames ({span / 25:.1f} s at 25 fps), resampled to 30; all clips")
        for source in sources:
            line, _ = model_report(model, index_of, args.features / source, clips, span)
            if line:
                print(f"- {source} {line.split('| ')[1]}")

    if args.reference in tops:
        print("\n## Same top guess as", args.reference, "(whole clip)")
        for source in sources:
            if source == args.reference:
                continue
            shared = [k for k in tops[source] if k in tops[args.reference]]
            if shared:
                same = sum(tops[source][k] == tops[args.reference][k] for k in shared)
                print(f"- {source}: {100 * same / len(shared):.1f}% of {len(shared)} clips")


if __name__ == "__main__":
    main()
