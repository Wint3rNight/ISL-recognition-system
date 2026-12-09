"""Checks the stream by hand: plays frames into it and prints what comes back.

Run with the service up:
  uv run python scripts/fake_client.py                      made-up frames, then the error cases
  uv run python scripts/fake_client.py --clip CLIP.npz      a recorded clip's keypoints (local-tests/fixtures), at 25
                                                            frames a second, with a second of no hands after it
"""

import argparse
import json
import time

import numpy as np
from websockets.exceptions import ConnectionClosed, InvalidStatus
from websockets.sync.client import connect

FEATURES = 258
RECORD = np.dtype([("t", "<f4"), ("x", "<f2", (FEATURES,))])
rng = np.random.default_rng(7)


def encode(t_ms: float, frame: np.ndarray) -> bytes:
    """One frame in the wire format: its time (float32 ms), then the 258 numbers (float16)."""
    record = np.zeros(1, RECORD)
    record["t"], record["x"] = t_ms, frame
    return record.tobytes()


def made_up(with_hands: bool) -> np.ndarray:
    pose = rng.uniform(0.2, 0.8, 132)
    hands = rng.uniform(0.2, 0.8, 126) if with_hands else np.zeros(126)
    return np.concatenate([pose, hands])


def show(reply: str) -> None:
    result = json.loads(reply)
    top = result["candidates"][0] if result["candidates"] else None
    best = f"{top['label']} ({top['sign_id']}) {top['confidence']:.2f}" if top else "-"
    window = result["window"]
    print(f"{window['start_ms']:6}-{window['end_ms']:<6} ms  {result['status']:<11} {best}")


def play(socket, frames: list[np.ndarray], start_ms: float, fps: float = 25.0) -> float:
    """Sends frames at their own pace and prints every answer that arrives."""
    t = start_ms
    for frame in frames:
        socket.send(encode(t, frame))
        t += 1000 / fps
        time.sleep(1 / fps / 4)  # a little faster than real time
        while True:
            try:
                show(socket.recv(timeout=0.001))
            except TimeoutError:
                break
    return t


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="ws://127.0.0.1:8001/v1/stream")
    parser.add_argument("--clip", help="A .npz with 'keypoints' (frames x 258) and 'label'")
    args = parser.parse_args()

    with connect(args.url, origin="http://localhost:5173") as socket:
        if args.clip:
            data = np.load(args.clip)
            print(f"playing {args.clip} ({data['label']}, {len(data['keypoints'])} frames):")
            t = play(socket, list(data["keypoints"]), 0.0)
            print("then a second with no hands:")
            no_hands = data["keypoints"][-1].copy()
            no_hands[132:] = 0
            play(socket, [no_hands] * 25, t)
            time.sleep(0.5)
            return
        print("3 s of made-up frames with hands, then 1 s without:")
        t = play(socket, [made_up(True) for _ in range(75)], 0.0)
        play(socket, [made_up(False) for _ in range(25)], t)
        print("then a frame of the wrong size:")
        socket.send(b"\x00" * 10)
        try:
            socket.recv(timeout=5)
        except ConnectionClosed as closed:
            print(f"closed: {closed.rcvd.code} {closed.rcvd.reason}")

    with connect(args.url, origin="http://localhost:5173") as socket:
        print("a frame with a NaN in it:")
        bad = made_up(True)
        bad[5] = np.nan
        socket.send(encode(0.0, bad))
        try:
            socket.recv(timeout=5)
        except ConnectionClosed as closed:
            print(f"closed: {closed.rcvd.code} {closed.rcvd.reason}")

    try:
        with connect(args.url, origin="https://some-other-site.example") as socket:
            socket.recv(timeout=5)
    except InvalidStatus as refused:
        print(f"another site's page: refused with HTTP {refused.response.status_code}")


if __name__ == "__main__":
    main()
