"""Prepares raw landmark frames for the model."""

import numpy as np

from .contract import HAND_POINTS, HAND_SIZE, POSE_POINTS, POSE_SIZE

LEFT_SHOULDER = 11
RIGHT_SHOULDER = 12

# What a hand MediaPipe didn't find reads as after normalisation, on average (x, y, z, the same for all 21 points).
# Normalising its zeros like real points, as training did, gives (0 - shoulder midpoint) / shoulder width: a value that
# depends on how big and where the signer is in the picture. The training videos were all framed alike (the signer
# stands back, shoulders about 14% of the picture's width), so the model only knows the value that framing gives. This
# is it: the median over the training path's keypoints of the INCLUDE Greetings test clips.
NO_HAND = np.array([-3.53, -2.59, 0.95], dtype=np.float32)


def has_hands(window: np.ndarray) -> bool:
    """True if any frame of the window (frames x 258) has a hand in it. A hand MediaPipe didn't find is all zeros."""
    return bool(np.any(window[:, POSE_SIZE:] != 0.0))


def normalise_shoulders(window: np.ndarray) -> np.ndarray:
    """Centres every point on the midpoint between the shoulders and scales by the shoulder width, frame by frame, so
    the model sees the same numbers whether you sit close to the camera or far. The same rule as the training and live
    code in ml/ (ml/inference/realtime_interpreter.py, _normalise_shoulders) for every point that was found. A hand that
    wasn't found reads as if the signer were framed like the training videos: NO_HAND on average over the window,
    moving with the shoulders from frame to frame as it did in training. Frames without both shoulders, or with a zero
    width, are left as they are. Returns a new array."""
    out = np.array(window, dtype=np.float32, copy=True)
    pose = out[:, :POSE_SIZE].reshape(-1, POSE_POINTS, 4)
    hands = out[:, POSE_SIZE:].reshape(-1, 2, HAND_POINTS, 3)
    missing = np.all(hands == 0.0, axis=(2, 3))  # frames x (left, right)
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
    hands[:] = (hands - shift[:, None]) / scale[:, None]
    # the window's average shoulders stand in for the training framing; each frame's shoulders move around them
    mid_avg, width_avg = mid[seen].mean(axis=0), width[seen].mean()
    no_hand = NO_HAND * (width_avg / scale[:, 0]) - (mid - mid_avg) / scale[:, 0]  # frames x 3
    for side in (0, 1):
        rows = missing[:, side] & seen
        hands[rows, side] = no_hand[rows][:, None, :]
    out[:, :POSE_SIZE] = pose.reshape(-1, POSE_SIZE)
    out[:, POSE_SIZE:] = hands.reshape(-1, 2 * HAND_SIZE)
    return out
