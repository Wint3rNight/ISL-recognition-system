"""Turns timestamped frames into the model's windows. A window is the last `window_ms` of frames, each normalised the
way the training data was, then resampled to 30 frames evenly spaced in time. The training data was made the same
way: every frame normalised, then the whole sign (about 2 to 3.5 s) squeezed into 30 frames. A camera's frame rate
doesn't matter, because the spacing comes from the timestamps.
"""

from collections.abc import Iterator

import numpy as np

from .contract import FEATURES, SEQUENCE
from .features import normalise_shoulders


def resample(frames: np.ndarray, times: np.ndarray, target: int = SEQUENCE) -> np.ndarray:
    """`target` frames evenly spaced between the first and last timestamp, every number linearly interpolated between
    the two frames around it. With a steady frame rate this is exactly the training's resampling by frame number."""
    frames = np.asarray(frames, dtype=np.float32)
    times = np.asarray(times, dtype=np.float64)
    if len(frames) == 1:
        return np.repeat(frames, target, axis=0)
    grid = np.linspace(times[0], times[-1], target)
    after = np.clip(np.searchsorted(times, grid, side="right"), 1, len(times) - 1)
    before = after - 1
    gap = times[after] - times[before]
    weight = np.divide(grid - times[before], gap, out=np.zeros_like(grid), where=gap > 0)[:, None]
    return (frames[before] * (1.0 - weight) + frames[after] * weight).astype(np.float32)


def prepare(frames: np.ndarray, times: np.ndarray) -> np.ndarray:
    """Raw frames (N x 258) and their times in ms -> one model window (30 x 258): normalise, then resample."""
    return resample(normalise_shoulders(frames), times)


def windows_over(frames: np.ndarray, times: np.ndarray, window_ms: float, every_ms: float, edge_ms: float | None = None) -> Iterator[tuple[float, float, np.ndarray]]:
    """The windows for a whole recording: one ending every `every_ms`, each covering the last `window_ms`, as the live
    stream answers. With `edge_ms`, the recording's first and last moments also get shorter windows (down to `edge_ms`
    long), so a sign right at the start or the end is seen in enough windows to count; a live stream doesn't need
    them, since people start the camera before signing. A recording shorter than one window gives one window over all
    of it. Yields (start ms, end ms, raw frames)."""
    times = np.asarray(times, dtype=np.float64)
    if len(times) == 0:
        return
    first, last = times[0], times[-1]
    if last - first < window_ms:
        yield float(first), float(last), frames
        return
    spans = []
    if edge_ms:
        end = first + edge_ms
        while end < first + window_ms - 1e-6:  # growing windows at the start
            spans.append((first, end))
            end += every_ms
    end = first + window_ms
    while end <= last + 1e-6:  # full windows
        spans.append((end - window_ms, end))
        end += every_ms
    if edge_ms:
        start = spans[-1][0] + every_ms
        while start <= last - edge_ms + 1e-6:  # shrinking windows at the end
            spans.append((start, last))
            start += every_ms
    for start, end in spans:
        inside = (times >= start) & (times <= end)
        if inside.sum() >= 2:
            yield float(start), float(end), frames[inside]


class TimedBuffer:
    """The recent frames of one live stream. push() keeps the last `window_ms` of frames and says when to answer: once
    the frames cover (nearly) a whole window, then every `every_ms` after that."""

    def __init__(self, window_ms: float, every_ms: float):
        self.window_ms = window_ms
        self.every_ms = every_ms
        self.times: list[float] = []
        self.frames: list[np.ndarray] = []
        self.last_answer = -np.inf

    def push(self, time_ms: float, frame: np.ndarray) -> bool:
        if self.times and time_ms <= self.times[-1]:
            self.reset()  # the clock went back: the camera or the page restarted
        self.times.append(time_ms)
        self.frames.append(frame)
        while self.times and self.times[0] < time_ms - self.window_ms:
            self.times.pop(0)
            self.frames.pop(0)
        full = time_ms - self.times[0] >= 0.9 * self.window_ms
        if full and time_ms - self.last_answer >= self.every_ms:
            self.last_answer = time_ms
            return True
        return False

    def window(self) -> tuple[float, float, np.ndarray, np.ndarray]:
        """(start ms, end ms, raw frames, their times) of the current window."""
        return self.times[0], self.times[-1], np.stack(self.frames), np.asarray(self.times)

    def reset(self) -> None:
        self.times.clear()
        self.frames.clear()
        self.last_answer = -np.inf


def check_frames(frames: np.ndarray) -> str | None:
    """Why these frames can't be used, or None if they can."""
    if frames.ndim != 2 or frames.shape[1] != FEATURES:
        return f"Expected frames of {FEATURES} numbers, got shape {list(frames.shape)}"
    if not np.all(np.isfinite(frames)):
        return "Frames contain NaN or infinite numbers"
    return None
