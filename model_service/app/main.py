"""The model service: health, what it expects, one-off recognition, and a live stream of answers.

Run: uv run uvicorn app.main:app --port 8001"""

import json
import logging
from contextlib import asynccontextmanager

import numpy as np
from anyio import to_thread
from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from .buffers import FrameBuffer
from .config import settings
from .contract import CONTRACT_VERSION, FEATURES, SEQUENCE, Candidate, RecognizeRequest, Result
from .features import has_hands
from .recognizer import Recognizer, load_recognizer

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("model_service")

FRAME_BYTES = FEATURES * 2  # one frame on the stream: 258 float16 values


class State:
    recognizer: Recognizer | None = None
    label_map: dict[int, str | None] = {}


@asynccontextmanager
async def lifespan(app: FastAPI):
    State.recognizer = load_recognizer(settings.recognizer)
    if settings.label_map_path.is_file():
        raw = json.loads(settings.label_map_path.read_text(encoding="utf-8"))
        State.label_map = {int(index): slug for index, slug in raw.items()}
    else:
        log.warning("No label map at %s: answers will carry no sign ids", settings.label_map_path)
    loaded = State.recognizer is not None
    log.info("Recognizer %s %s", settings.recognizer, f"loaded ({State.recognizer.info.version})" if loaded else "unavailable")
    yield


app = FastAPI(title="Ishaara model service", version=CONTRACT_VERSION, lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins, allow_methods=["GET", "POST"], allow_headers=["*"])


def model_info() -> dict:
    if State.recognizer is None:
        return {"name": settings.recognizer, "version": None}
    return {"name": State.recognizer.info.name, "version": State.recognizer.info.version}


async def answer(window: np.ndarray, frames: dict | None = None) -> Result:
    """Turns one window (30 x 258 raw frames) into an answer: no hands, unavailable, or the top candidates."""
    if State.recognizer is None:
        return Result(status="unavailable", window=frames, model=model_info())
    if not has_hands(window):
        return Result(status="no_hands", window=frames, model=model_info())
    # The model runs on a worker thread, so one slow prediction doesn't hold up every other connection.
    probs = (await to_thread.run_sync(State.recognizer.predict, window[None, ...]))[0]
    classes = State.recognizer.info.classes
    top = np.argsort(probs)[::-1][: settings.top_k]
    candidates = [Candidate(sign_id=State.label_map.get(int(i)), label=classes[int(i)], confidence=round(float(probs[i]), 4)) for i in top]
    status = "ok" if candidates[0].confidence >= settings.uncertain_below else "uncertain"
    return Result(status=status, candidates=candidates, window=frames, model=model_info())


@app.get("/v1/health")
async def health() -> dict:
    return {
        "ok": True,
        "recognizer": settings.recognizer,
        "model_loaded": State.recognizer is not None,
        "version": State.recognizer.info.version if State.recognizer else None,
    }


@app.get("/v1/info")
async def info() -> dict:
    return {
        "contract_version": CONTRACT_VERSION,
        "classes": len(State.recognizer.info.classes) if State.recognizer else 0,
        "sequence_length": SEQUENCE,
        "feature_size": FEATURES,
        "stride": settings.stride,
    }


@app.post("/v1/recognize")
async def recognize(body: RecognizeRequest) -> Result:
    window = np.asarray(body.frames, dtype=np.float32)
    if window.shape != (SEQUENCE, FEATURES):
        raise HTTPException(422, f"Expected {SEQUENCE} frames of {FEATURES} numbers, got shape {list(window.shape)}")
    return await answer(window)


@app.websocket("/v1/stream")
async def stream(socket: WebSocket) -> None:
    """Send frames as binary messages of 258 float16 values; an answer comes back as JSON every `stride` frames once
    the first 30 have arrived."""
    # Browsers don't apply CORS to WebSockets, so the origin is checked here: only the web app's pages may connect.
    origin = socket.headers.get("origin")
    if origin is not None and origin not in settings.cors_origins:
        await socket.close(code=4403, reason="This origin may not use the stream")
        return
    await socket.accept()
    buffer = FrameBuffer(settings.stride)
    try:
        while True:
            data = await socket.receive_bytes()
            if len(data) != FRAME_BYTES:
                await socket.close(code=4400, reason=f"A frame is {FEATURES} float16 values ({FRAME_BYTES} bytes), got {len(data)} bytes")
                return
            frame = np.frombuffer(data, dtype=np.float16).astype(np.float32)
            if buffer.push(frame):
                frames = {"from": buffer.count - SEQUENCE, "to": buffer.count}
                result = await answer(buffer.window(), frames)
                await socket.send_text(result.model_dump_json())
    except WebSocketDisconnect:
        return
