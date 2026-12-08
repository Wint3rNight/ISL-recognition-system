"""The real model: the BiLSTM with attention from ml/models/sequence_model.py, loaded from its checkpoint. Needs
torch, which comes with the "model" extra (uv sync --extra model)."""

import sys
from pathlib import Path

import numpy as np

from ..features import normalise_shoulders
from ..recognizer import ModelInfo


class BiLSTMRecognizer:
    def __init__(self, model_path: Path, ml_dir: Path, name: str):
        import torch  # imported here so the service runs without torch while it uses the stub

        if not model_path.is_file():
            raise FileNotFoundError(f"no weights at {model_path}")
        if str(ml_dir) not in sys.path:
            sys.path.insert(0, str(ml_dir))
        from models.sequence_model import get_model

        # weights_only: the checkpoint is read as data and can't run code. It holds the weights, the class list and a
        # small config (see ml/training/train.py).
        checkpoint = torch.load(model_path, map_location="cpu", weights_only=True)
        config = checkpoint.get("config", {})
        mapping = checkpoint["class_mapping"]
        classes = [mapping[str(i)] for i in range(len(mapping))]
        model = get_model(
            num_classes=len(classes),
            input_size=config.get("input_size", 258),
            hidden_size=config.get("hidden_size", 256),
            num_layers=config.get("num_layers", 2),
            dropout=config.get("dropout", 0.4),
        )
        model.load_state_dict(checkpoint["model_state_dict"])
        model.eval()
        torch.set_num_threads(max(1, torch.get_num_threads() // 2))
        self._torch = torch
        self._model = model
        version = f"{model_path.stem}-top1-{checkpoint['best_top1']:.1f}" if "best_top1" in checkpoint else model_path.stem
        self.info = ModelInfo(name=name, version=version, classes=classes)

    def predict(self, batch: np.ndarray) -> np.ndarray:
        prepared = np.stack([normalise_shoulders(window) for window in batch])
        with self._torch.inference_mode():
            logits = self._model(self._torch.from_numpy(prepared))
            return self._torch.softmax(logits, dim=-1).numpy()
