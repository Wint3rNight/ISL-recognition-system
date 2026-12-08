"""A stand-in recognizer for building the site before the real model exists. Its answers are made up but repeatable:
the same frames always give the same answer, and some come out sure and some unsure, so every state of the
translator can be seen."""

import numpy as np

from .recognizer import ModelInfo


class StubRecognizer:
    def __init__(self, classes: list[str]):
        self.info = ModelInfo(name="stub", version="stub-1", classes=classes)

    def predict(self, batch: np.ndarray) -> np.ndarray:
        out = np.empty((batch.shape[0], len(self.info.classes)), dtype=np.float32)
        for i, window in enumerate(batch):
            seed = int(abs(float(window.mean())) * 1e6) % (2**32)
            rng = np.random.default_rng(seed)
            sharpness = rng.uniform(1.0, 9.0)  # low: a spread-out, unsure answer; high: one clear winner
            logits = rng.normal(size=len(self.info.classes)) * sharpness
            exp = np.exp(logits - logits.max())
            out[i] = exp / exp.sum()
        return out
