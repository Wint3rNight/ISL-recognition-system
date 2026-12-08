"""What the web app and the model service agree on: the shape of a frame, a window, and an answer."""

from typing import Literal

from pydantic import BaseModel, Field

# One frame: MediaPipe pose (33 points x [x, y, z, visibility]) then the left and right hands (21 points x [x, y, z]
# each), raw from the browser. The service normalises them the way the model was trained.
POSE_POINTS = 33
HAND_POINTS = 21
POSE_SIZE = POSE_POINTS * 4  # 132
HAND_SIZE = HAND_POINTS * 3  # 63
FEATURES = POSE_SIZE + 2 * HAND_SIZE  # 258
SEQUENCE = 30  # frames per window, about one second
CONTRACT_VERSION = "1"

Status = Literal["ok", "uncertain", "no_hands", "unavailable"]


class Candidate(BaseModel):
    sign_id: str | None = Field(description="The catalog's sign slug, or null if this class has no sign yet")
    label: str = Field(description="The model's own label for the class")
    confidence: float


class Result(BaseModel):
    status: Status
    candidates: list[Candidate] = []
    window: dict | None = Field(default=None, description="For the stream: which frames this answer covers")
    model: dict = Field(description="Which recognizer answered: its name and version")


class RecognizeRequest(BaseModel):
    frames: list[list[float]] = Field(description=f"{SEQUENCE} frames of {FEATURES} numbers")
