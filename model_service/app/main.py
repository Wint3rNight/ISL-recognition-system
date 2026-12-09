"""The model service: health, what it expects, one-off recognition, and a live stream of answers.

Run: uv run uvicorn app.main:app --port 8001"""

import json
import logging
from contextlib import asynccontextmanager

import numpy as np
from anyio import to_thread
from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .contract import CONTRACT_VERSION, FEATURES, FRAME_BYTES, SEQUENCE, Candidate, RecognizeRequest, Result, Transcript
from .features import has_hands
from .labels import clean_label
from .recognizer import Recognizer, load_recognizer
from .windows import TimedBuffer, check_frames, prepare, windows_over

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("model_service")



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


@app.middleware("http")
async def limit_body(request: Request, call_next):
    """Turns away a request body that says it's bigger than an upload may be, before reading any of it."""
    length = request.headers.get("content-length")
    if length is not None and length.isdigit() and int(length) > settings.max_upload_bytes:
        return JSONResponse({"detail": f"Uploads are limited to {settings.max_upload_bytes // (1024 * 1024)} MB"}, status_code=413)
    return await call_next(request)


def decode(data: bytes) -> tuple[np.ndarray, np.ndarray]:
    """Frames in the wire format (520 bytes each: a float32 time in ms, then 258 float16 numbers) -> (times, frames)."""
    records = np.frombuffer(data, dtype=np.dtype([("t", "<f4"), ("x", "<f2", (FEATURES,))]))
    return records["t"].astype(np.float64), records["x"].astype(np.float32)


def model_info() -> dict:
    if State.recognizer is None:
        return {"name": settings.recognizer, "version": None}
    return {"name": State.recognizer.info.name, "version": State.recognizer.info.version}


def candidates(probs: np.ndarray) -> list[Candidate]:
    classes = State.recognizer.info.classes
    top = np.argsort(probs)[::-1][: settings.top_k]
    return [Candidate(sign_id=State.label_map.get(int(i)), label=clean_label(classes[int(i)]), confidence=round(float(probs[i]), 4)) for i in top]


def result_for(probs: np.ndarray | None, raw: np.ndarray, start_ms: float, end_ms: float) -> Result:
    """One answer: unavailable without a model, no_hands if no frame of the window has a hand, else the top guesses
    ("uncertain" when the best is under the threshold)."""
    window = {"start_ms": round(start_ms), "end_ms": round(end_ms)}
    if State.recognizer is None:
        return Result(status="unavailable", window=window, model=model_info())
    if not has_hands(raw) or probs is None:
        return Result(status="no_hands", window=window, model=model_info())
    found = candidates(probs)
    status = "ok" if found[0].confidence >= settings.uncertain_below else "uncertain"
    return Result(status=status, candidates=found, window=window, model=model_info())


async def predict(windows: list[np.ndarray]) -> np.ndarray:
    # The model runs on a worker thread, so one slow prediction doesn't hold up every other connection.
    return await to_thread.run_sync(State.recognizer.predict, np.stack(windows))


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
        "window_ms": settings.window_ms,
        "predict_every_ms": settings.predict_every_ms,
        "frame_bytes": FRAME_BYTES,
    }


@app.post("/v1/recognize")
async def recognize(body: RecognizeRequest) -> Result:
    """One sign: its raw frames (and their times, or 25 a second), squeezed into one window the training way."""
    if any(len(f) != FEATURES for f in body.frames):
        raise HTTPException(422, f"Every frame needs {FEATURES} numbers")
    frames = np.asarray(body.frames, dtype=np.float32)
    problem = check_frames(frames)
    times = np.asarray(body.times_ms, dtype=np.float64) if body.times_ms is not None else np.arange(len(body.frames)) * 40.0
    if problem is None and (len(times) != len(frames) or np.any(np.diff(times) <= 0)):
        problem = "times_ms needs one increasing time per frame"
    if problem:
        raise HTTPException(422, problem)
    probs = (await predict([prepare(frames, times)]))[0] if State.recognizer and has_hands(frames) else None
    return result_for(probs, frames, times[0], times[-1])


@app.post("/v1/transcribe")
async def transcribe(request: Request) -> Transcript:
    """A whole recording, in the stream's wire format, as one request body. The answer is what the stream would have
    said for each window, so the web app's caption engine turns uploads and live signing into words the same way."""
    data = await request.body()
    if len(data) > settings.max_upload_bytes:
        raise HTTPException(413, f"Uploads are limited to {settings.max_upload_bytes // (1024 * 1024)} MB")
    if not data or len(data) % FRAME_BYTES:
        raise HTTPException(422, f"The body must be whole frames of {FRAME_BYTES} bytes")
    times, frames = decode(data)
    problem = check_frames(frames)
    if problem is None and np.any(np.diff(times) <= 0):
        problem = "Frame times must increase"
    if problem:
        raise HTTPException(422, problem)
    spans = list(windows_over(frames, times, settings.window_ms, settings.predict_every_ms, settings.upload_edge_ms))
    ready = [i for i, (_, _, raw) in enumerate(spans) if has_hands(raw)]
    probs = await predict([prepare(spans[i][2], times[(times >= spans[i][0]) & (times <= spans[i][1])]) for i in ready]) if State.recognizer and ready else []
    by_window = dict(zip(ready, probs))
    results = [result_for(by_window.get(i), raw, start, end) for i, (start, end, raw) in enumerate(spans)]
    return Transcript(results=results, frames=len(frames), duration_ms=float(times[-1] - times[0]))


@app.websocket("/v1/stream")
async def stream(socket: WebSocket) -> None:
    """Send frames as binary messages (520 bytes: a float32 time in ms, then 258 float16 numbers); answers come back as
    JSON every `predict_every_ms` once the frames cover a window. A malformed frame closes the stream with 4400."""
    # Browsers don't apply CORS to WebSockets, so the origin is checked here: only the web app's pages may connect.
    origin = socket.headers.get("origin")
    if origin is not None and origin not in settings.cors_origins:
        await socket.close(code=4403, reason="This origin may not use the stream")
        return
    await socket.accept()
    buffer = TimedBuffer(settings.window_ms, settings.predict_every_ms)
    try:
        while True:
            data = await socket.receive_bytes()
            if len(data) != FRAME_BYTES:
                await socket.close(code=4400, reason=f"A frame is {FRAME_BYTES} bytes (a float32 time, then {FEATURES} float16 values), got {len(data)}")
                return
            times, frames = decode(data)
            if not np.all(np.isfinite(frames)) or not np.isfinite(times[0]):
                await socket.close(code=4400, reason="A frame contained NaN or infinite numbers")
                return
            if buffer.push(float(times[0]), frames[0]):
                start, end, raw, window_times = buffer.window()
                probs = (await predict([prepare(raw, window_times)]))[0] if State.recognizer and has_hands(raw) else None
                await socket.send_text(result_for(probs, raw, start, end).model_dump_json())
    except WebSocketDisconnect:
        return
