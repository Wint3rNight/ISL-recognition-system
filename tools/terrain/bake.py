"""Bakes the mountains the home page shows: real heights around Everest, from the free Terrain Tiles on AWS (Mapzen's
terrain tiles; SRTM and GMTED2010 data courtesy of the U.S. Geological Survey).

uv run --with numpy --with pillow python -I tools/terrain/bake.py --cache /tmp/isl-terrain-dl \
    --out web/src/world/assets/himalaya.bin

It downloads a 3 x 2 block of zoom-10 tiles (about 103 x 69 km, Everest near the middle), decodes the heights (the
tiles store metres as red * 256 + green + blue / 256 - 32768), and resamples them to a 384 x 256 grid of whole metres,
written as little-endian 16-bit numbers, row by row from north to south.
"""

import argparse
import io
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image

ZOOM = 10
TILES_X = range(758, 761)
TILES_Y = range(428, 430)
URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
WIDTH, HEIGHT = 384, 256


def tile(cache: Path, x: int, y: int) -> np.ndarray:
    path = cache / f"{ZOOM}-{x}-{y}.png"
    if not path.exists():
        with urllib.request.urlopen(URL.format(z=ZOOM, x=x, y=y), timeout=60) as response:
            path.write_bytes(response.read())
    rgb = np.asarray(Image.open(io.BytesIO(path.read_bytes())).convert("RGB"), dtype=np.float64)
    return rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256 - 32768


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache", type=Path, required=True, help="Where the downloaded tiles are kept")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    rows = [np.concatenate([tile(args.cache, x, y) for x in TILES_X], axis=1) for y in TILES_Y]
    heights = np.concatenate(rows, axis=0)
    resampled = np.asarray(Image.fromarray(heights.astype(np.float32), mode="F").resize((WIDTH, HEIGHT), Image.Resampling.BILINEAR))
    metres = np.clip(np.round(resampled), 0, 65535).astype("<u2")
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_bytes(metres.tobytes())
    peak = np.unravel_index(np.argmax(metres), metres.shape)
    print(f"{heights.shape[1]} x {heights.shape[0]} source pixels -> {WIDTH} x {HEIGHT}; heights {metres.min()}-{metres.max()} m, highest at column {peak[1]}, row {peak[0]}")
    print(f"{args.out}: {args.out.stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    main()
