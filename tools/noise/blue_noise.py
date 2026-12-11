"""Bakes a 64 x 64 blue noise texture for the clouds' ray march (web/src/world/blueNoise.ts).

Blue noise: every value from 0 to 255 is used equally, and pixels with similar values sit far apart, so the step
offsets it gives the clouds leave a fine, even grain with no pattern (white noise clumps; interleaved gradient noise
leaves a hatch). Made with Ulichney's void-and-cluster method: dots are added one at a time where the pattern is
emptiest (and taken away where it's most crowded), each dot's turn becomes its value, and "crowded" is measured by
blurring the dots with a Gaussian that wraps round the edges, so the texture tiles.

Run from the repository root:  python3 tools/noise/blue_noise.py
"""

import base64
from pathlib import Path

import numpy as np

N = 64
SIGMA = 1.5

y, x = np.mgrid[0:N, 0:N]
dx = np.minimum(x, N - x)
dy = np.minimum(y, N - y)
KERNEL = np.exp(-(dx**2 + dy**2) / (2 * SIGMA**2))  # centred on (0, 0), wrapping
KERNEL_F = np.fft.fft2(KERNEL)


def energy(pattern):
    return np.real(np.fft.ifft2(np.fft.fft2(pattern.astype(float)) * KERNEL_F))


def kernel_at(i, j):
    return np.roll(np.roll(KERNEL, i, axis=0), j, axis=1)


def tightest(pattern, e):
    return divmod(int(np.argmax(np.where(pattern, e, -np.inf))), N)


def emptiest(pattern, e):
    return divmod(int(np.argmin(np.where(pattern, np.inf, e))), N)


rng = np.random.default_rng(7)
start = np.zeros((N, N), bool)
ones = N * N // 10
start.flat[rng.choice(N * N, ones, replace=False)] = True

# spread the first dots evenly: move the most crowded one to the emptiest spot until it would go back where it was
e = energy(start)
while True:
    i, j = tightest(start, e)
    start[i, j] = False
    e -= kernel_at(i, j)
    k, l = emptiest(start, e)
    start[k, l] = True
    e += kernel_at(k, l)
    if (k, l) == (i, j):
        break

rank = np.zeros((N, N), int)
# the first dots' turns, counting down: take away the most crowded each time
p, e = start.copy(), energy(start)
for r in range(ones - 1, -1, -1):
    i, j = tightest(p, e)
    p[i, j] = False
    e -= kernel_at(i, j)
    rank[i, j] = r
# then up to half: add where it's emptiest
p, e = start.copy(), energy(start)
for r in range(ones, N * N // 2):
    i, j = emptiest(p, e)
    p[i, j] = True
    e += kernel_at(i, j)
    rank[i, j] = r
# the rest: the gaps are now the fewer, so fill the most crowded gap each time
q = ~p
e = energy(q)
for r in range(N * N // 2, N * N):
    i, j = tightest(q, e)
    q[i, j] = False
    e -= kernel_at(i, j)
    rank[i, j] = r

values = (rank * 256 // (N * N)).astype(np.uint8)
assert sorted(np.bincount(values.ravel(), minlength=256)) == [16] * 256  # every value used equally

out = Path(__file__).resolve().parents[2] / 'web/src/world/blueNoise.ts'
encoded = base64.b64encode(values.tobytes()).decode()
lines = [encoded[i : i + 116] for i in range(0, len(encoded), 116)]
out.write_text(
    '// A 64 x 64 blue noise texture (one byte a pixel, row by row), for the clouds\' step offsets: baked by\n'
    '// tools/noise/blue_noise.py, which says what it is and how it\'s made. Don\'t edit by hand.\n'
    'export const BLUE_NOISE_SIZE = 64\n'
    'export const BLUE_NOISE =\n'
    + ' +\n'.join(f"  '{line}'" for line in lines)
    + '\n'
)
print(f'wrote {out} ({len(values.tobytes())} bytes)')
