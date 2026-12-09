"""Decodes the INCLUDE test clips of some categories into JPEG frames, so every extractor (legacy Python, Python tasks,
the browser) reads exactly the same pixels. Writes <out>/<clip>/000000.jpg ... and <out>/manifest.json.

uv run python frames.py --videos ~/Datasets/INCLUDE/videos --split ~/Datasets/INCLUDE/meta/test.parquet \
    --categories Greetings --out ~/Datasets/INCLUDE/frames
"""

import argparse
import json
from pathlib import Path

import cv2
import pandas as pd


def find_video(videos: Path, path: str) -> Path | None:
    """The split's path ("Greetings/48. Hello/MVI_9992.MOV"), or the same file under a sign folder of the same name if
    the zips unpack with a different top folder."""
    exact = videos / path
    if exact.is_file():
        return exact
    sign, name = Path(path).parent.name, Path(path).name
    return next((p for p in videos.rglob(name) if p.parent.name == sign), None)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--videos", type=Path, required=True, help="Folder the category zips were unpacked into")
    parser.add_argument("--split", type=Path, required=True, help="The split's parquet file (ai4bharat/INCLUDE)")
    parser.add_argument("--categories", nargs="+", required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--quality", type=int, default=95, help="JPEG quality")
    parser.add_argument("--seen", type=Path, nargs="*", default=[], help="Split files the model trained on (train, val)")
    args = parser.parse_args()

    rows = pd.read_parquet(args.split)
    # The published test split repeats some rows, and some of its videos are also in train or val, which the model
    # trained on: each clip is kept once and marked "seen" if so.
    rows = rows[rows.parent_label.isin(args.categories)].drop_duplicates("video_path")
    seen = set().union(*(set(pd.read_parquet(path).video_path) for path in args.seen)) if args.seen else set()
    args.out.mkdir(parents=True, exist_ok=True)
    clips, missing = [], []
    for row in rows.itertuples():
        video = find_video(args.videos, row.video_path)
        if video is None:
            missing.append(row.video_path)
            continue
        # "48. Hello/MVI_9992.MOV" becomes the clip name "48-MVI_9992"
        clip = f"{Path(row.video_path).parent.name.split('.')[0].strip()}-{video.stem}"
        folder = args.out / clip
        folder.mkdir(exist_ok=True)
        capture = cv2.VideoCapture(str(video))
        fps = capture.get(cv2.CAP_PROP_FPS) or 25.0
        width, height = int(capture.get(cv2.CAP_PROP_FRAME_WIDTH)), int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT))
        count = 0
        while True:
            ok, bgr = capture.read()
            if not ok:
                break
            cv2.imwrite(str(folder / f"{count:06d}.jpg"), bgr, [cv2.IMWRITE_JPEG_QUALITY, args.quality])
            count += 1
        capture.release()
        clips.append({"clip": clip, "label": row.label, "category": row.parent_label, "video": row.video_path, "seen": row.video_path in seen, "fps": fps, "frames": count, "width": width, "height": height})
        print(f"{clip}: {count} frames at {fps:.2f} fps, {width}x{height} ({row.label})")
    (args.out / "manifest.json").write_text(json.dumps({"clips": clips, "missing": missing}, indent=1))
    print(f"{len(clips)} clips, {sum(c['frames'] for c in clips)} frames, {len(missing)} missing")


if __name__ == "__main__":
    main()
