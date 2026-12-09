"""The service's settings, from the environment (or model_service/.env on a laptop)."""

import os
from dataclasses import dataclass, field
from pathlib import Path

SERVICE_DIR = Path(__file__).resolve().parent.parent


def _load_env_file(path: Path) -> None:
    """Reads KEY=VALUE lines into the environment. Real environment variables win, and empty values are skipped."""
    if not path.is_file():
        return
    for line in path.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        if value := value.strip().strip('"').strip("'"):
            os.environ.setdefault(key.strip(), value)


_load_env_file(SERVICE_DIR / ".env")


def _path(name: str, default: Path) -> Path:
    value = os.environ.get(name)
    return Path(value) if value else default


def _list(name: str, default: str) -> list[str]:
    return [item.strip() for item in os.environ.get(name, default).split(",") if item.strip()]


@dataclass(frozen=True)
class Settings:
    recognizer: str = field(default_factory=lambda: os.environ.get("RECOGNIZER", "stub"))
    model_name: str = field(default_factory=lambda: os.environ.get("MODEL_NAME", "isl-bilstm-include"))
    model_path: Path = field(default_factory=lambda: _path("MODEL_PATH", SERVICE_DIR.parent / "ml" / "models" / "best_isl_include50.pt"))
    ml_dir: Path = field(default_factory=lambda: _path("ML_DIR", SERVICE_DIR.parent / "ml"))
    classes_path: Path = field(default_factory=lambda: _path("CLASSES_PATH", SERVICE_DIR.parent / "ml" / "data" / "processed" / "class_mapping.json"))
    label_map_path: Path = field(default_factory=lambda: _path("LABEL_MAP_PATH", SERVICE_DIR / "label_map.json"))
    cors_origins: list[str] = field(default_factory=lambda: _list("CORS_ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"))
    # Below this top confidence the answer is "uncertain" (the live interpreter in ml/inference uses 0.80 too).
    uncertain_below: float = field(default_factory=lambda: float(os.environ.get("UNCERTAIN_BELOW", "0.80")))
    top_k: int = field(default_factory=lambda: int(os.environ.get("TOP_K", "5")))
    # A window covers this much time; training squeezed whole signs (about 2 to 3.5 s) into 30 frames, and windows
    # shorter than about 2 s lose most of the accuracy (measured in tools/parity).
    window_ms: float = field(default_factory=lambda: float(os.environ.get("WINDOW_MS", "2400")))
    # A new answer this often once a window is full.
    predict_every_ms: float = field(default_factory=lambda: float(os.environ.get("PREDICT_EVERY_MS", "200")))
    # Uploads also get windows this short at the recording's start and end, so a sign right at either edge is seen often
    # enough to count (on recorded signing: 27% -> 22% word error; 1.2 s adds wrong words).
    upload_edge_ms: float = field(default_factory=lambda: float(os.environ.get("UPLOAD_EDGE_MS", "1600")))
    # The largest upload /v1/transcribe takes: 8 MB is about 8 minutes at 30 frames a second.
    max_upload_bytes: int = field(default_factory=lambda: int(os.environ.get("MAX_UPLOAD_BYTES", str(8 * 1024 * 1024))))


settings = Settings()
