"""What the web app and the model service agree on: the shape of a frame, a window, and an answer."""

from typing import Literal

from pydantic import BaseModel, Field

# One frame: MediaPipe pose (33 points x [x, y, z, visibility]) then the left and right hands (21 points x [x, y, z]
# each), raw from the browser. The service normalises them the way the model was trained.
# On the stream and in uploads, each frame is 520 bytes: its time in ms (float32), then the 258 numbers (float16), all
# little-endian. The times let the service build windows by time, whatever the camera's frame rate.
POSE_POINTS = 33
HAND_POINTS = 21
POSE_SIZE = POSE_POINTS * 4  # 132
HAND_SIZE = HAND_POINTS * 3  # 63
FEATURES = POSE_SIZE + 2 * HAND_SIZE  # 258
SEQUENCE = 30  # frames per model window; a window covers about 2.4 s of signing, resampled to 30
CONTRACT_VERSION = "2"
FRAME_BYTES = 4 + FEATURES * 2  # 520

Status = Literal["ok", "uncertain", "no_hands", "unavailable"]


class Candidate(BaseModel):
    sign_id: str | None = Field(description="The catalog's sign slug, or null if this class has no sign yet")
    label: str = Field(description="The class's name in English, as the model knows it (\"Thank you\")")
    confidence: float


class Result(BaseModel):
    status: Status
    candidates: list[Candidate] = []
    window: dict | None = Field(default=None, description="The time this answer covers: {start_ms, end_ms}")
    model: dict = Field(description="Which recognizer answered: its name and version")


class RecognizeRequest(BaseModel):
    frames: list[list[float]] = Field(min_length=2, max_length=600, description=f"Raw frames of {FEATURES} numbers, one sign")
    times_ms: list[float] | None = Field(default=None, description="Each frame's time; without them, 25 frames a second")


class Transcript(BaseModel):
    results: list[Result] = Field(description="One answer per window, as the stream would have given them")
    frames: int
    duration_ms: float
