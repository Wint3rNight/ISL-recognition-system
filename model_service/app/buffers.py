"""The last 30 frames of one stream."""

import numpy as np

from .contract import FEATURES, SEQUENCE


class FrameBuffer:
    """A ring of the most recent frames. push() says when to answer: once the first 30 have arrived, then every
    `stride` frames after that."""

    def __init__(self, stride: int, sequence: int = SEQUENCE, features: int = FEATURES):
        self.stride = stride
        self.frames = np.zeros((sequence, features), dtype=np.float32)
        self.count = 0  # frames received in total

    def push(self, frame: np.ndarray) -> bool:
        self.frames[self.count % len(self.frames)] = frame
        self.count += 1
        full = self.count >= len(self.frames)
        return full and (self.count - len(self.frames)) % self.stride == 0

    def window(self) -> np.ndarray:
        """The last 30 frames, oldest first."""
        start = self.count % len(self.frames)
        return np.roll(self.frames, -start, axis=0)
