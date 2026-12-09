"""The recognizer interface. Anything that turns windows of frames into class probabilities can sit behind it: the stub,
the BiLSTM from ml/, or another model later."""

import json
import logging
from dataclasses import dataclass, field
from typing import Protocol

import numpy as np

from .config import settings
from .contract import FEATURES, SEQUENCE

log = logging.getLogger(__name__)


@dataclass(frozen=True)
class ModelInfo:
    name: str
    version: str
    classes: list[str] = field(default_factory=list)
    sequence_length: int = SEQUENCE
    feature_size: int = FEATURES


class Recognizer(Protocol):
    info: ModelInfo

    def predict(self, batch: np.ndarray) -> np.ndarray:
        """(windows, 30, 258) prepared windows in (normalised and resampled, app/windows.py), (windows, classes)
        probabilities out."""
        ...


def read_classes() -> list[str]:
    """The model's class labels in class order, from the class list file."""
    mapping = json.loads(settings.classes_path.read_text(encoding="utf-8"))
    return [mapping[str(i)] for i in range(len(mapping))]


def load_recognizer(kind: str) -> Recognizer | None:
    """The recognizer named by RECOGNIZER, or None if it can't load (its weights or torch are missing). The service
    then answers "unavailable" instead of failing."""
    try:
        if kind == "stub":
            from .stub import StubRecognizer

            return StubRecognizer(read_classes())
        if kind == "bilstm":
            from .adapters.bilstm import BiLSTMRecognizer

            return BiLSTMRecognizer(settings.model_path, settings.ml_dir, settings.model_name)
        log.error("Unknown recognizer %r (expected stub or bilstm)", kind)
    except Exception as error:  # a missing file, a missing package, a bad checkpoint: all mean "unavailable"
        log.warning("Recognizer %r didn't load: %s", kind, error)
    return None
