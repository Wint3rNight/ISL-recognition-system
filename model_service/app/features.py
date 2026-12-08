"""Prepares raw landmark frames for the model."""

import numpy as np

from .contract import HAND_POINTS, HAND_SIZE, POSE_POINTS, POSE_SIZE

LEFT_SHOULDER = 11
RIGHT_SHOULDER = 12


def has_hands(window: np.ndarray) -> bool:
    """True if any frame of the window (frames x 258) has a hand in it. A hand MediaPipe didn't find is all zeros."""
    return bool(np.any(window[:, POSE_SIZE:] != 0.0))


def normalise_shoulders(window: np.ndarray) -> np.ndarray:
    """Centres every point on the midpoint between the shoulders and scales by the shoulder width, frame by frame, so
    the model sees the same numbers whether you sit close to the camera or far. The same rule as the training and live
    code in ml/ (ml/inference/realtime_interpreter.py, _normalise_shoulders): frames without both shoulders, or with a
    zero width, are left as they are. Returns a new array."""
    out = np.array(window, dtype=np.float32, copy=True)
    pose = out[:, :POSE_SIZE].reshape(-1, POSE_POINTS, 4)
    hands = out[:, POSE_SIZE:].reshape(-1, 2 * HAND_POINTS, 3)
    left = pose[:, LEFT_SHOULDER, :3]
    right = pose[:, RIGHT_SHOULDER, :3]
    width = np.linalg.norm(left - right, axis=1)
    seen = ~(np.all(np.isclose(left, 0.0), axis=1) & np.all(np.isclose(right, 0.0), axis=1)) & (width >= 1e-6)
    if not np.any(seen):
        return out
    mid = (left + right) / 2.0
    scale = np.where(seen, width, 1.0)[:, None, None]
    shift = np.where(seen[:, None], mid, 0.0)[:, None, :]
    pose[:, :, :3] = (pose[:, :, :3] - shift) / scale
    hands[:, :, :] = (hands - shift) / scale
    out[:, :POSE_SIZE] = pose.reshape(-1, POSE_SIZE)
    out[:, POSE_SIZE:] = hands.reshape(-1, 2 * HAND_SIZE)
    return out
