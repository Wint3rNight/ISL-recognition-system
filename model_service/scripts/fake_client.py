"""Checks the stream by hand: sends made-up frames and prints what comes back.

Run with the service up: uv run python scripts/fake_client.py [ws://127.0.0.1:8001/v1/stream]"""

import json
import sys

import numpy as np
from websockets.exceptions import ConnectionClosed, InvalidStatus
from websockets.sync.client import connect

URL = sys.argv[1] if len(sys.argv) > 1 else "ws://127.0.0.1:8001/v1/stream"
POSE, HANDS = 132, 126
rng = np.random.default_rng(7)


def frame(with_hands: bool) -> bytes:
    pose = rng.uniform(0.2, 0.8, POSE)
    hands = rng.uniform(0.2, 0.8, HANDS) if with_hands else np.zeros(HANDS)
    return np.concatenate([pose, hands]).astype(np.float16).tobytes()


def show(sent: int, reply: str) -> None:
    result = json.loads(reply)
    top = result["candidates"][0] if result["candidates"] else None
    best = f"{top['sign_id'] or top['label']} {top['confidence']:.2f}" if top else "-"
    print(f"after frame {sent:3}: {result['status']:<11} {best:<24} window {result['window']}")


with connect(URL, origin="http://localhost:5173") as socket:
    print("40 frames with hands:")
    for sent in range(1, 41):
        socket.send(frame(True))
        if sent >= 30 and (sent - 30) % 5 == 0:
            show(sent, socket.recv(timeout=5))
    print("then 30 frames without hands:")
    for sent in range(41, 71):
        socket.send(frame(False))
        if (sent - 30) % 5 == 0:
            show(sent, socket.recv(timeout=5))
    print("then a frame of the wrong size:")
    socket.send(b"\x00" * 10)
    try:
        socket.recv(timeout=5)
    except ConnectionClosed as closed:
        print(f"closed: {closed.rcvd.code} {closed.rcvd.reason}")

try:
    with connect(URL, origin="https://some-other-site.example") as socket:
        socket.recv(timeout=5)
except InvalidStatus as refused:
    print(f"another site's page: refused with HTTP {refused.response.status_code}")
