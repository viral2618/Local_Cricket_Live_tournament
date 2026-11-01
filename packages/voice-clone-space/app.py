"""GullyCast voice-clone Space — XTTS-v2 (CPU, free tier).

POST /synthesize
  multipart/form-data:
    text     : commentary line (hinglish/hindi)
    language : 'hi' default
    sample   : wav file (user's 20-30s voice sample)
  -> audio/wav (caller transcodes to mp3)

GET /health -> {"ok": true}

XTTS-v2 uses the Coqui Public Model License — non-commercial use only.
"""
import os
import uuid
from pathlib import Path

from fastapi import FastAPI, File, Form, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from starlette.background import BackgroundTask
from TTS.api import TTS

app = FastAPI()
CACHE = Path("/tmp/gcvcs")
CACHE.mkdir(parents=True, exist_ok=True)

tts = None


def model() -> TTS:
    global tts
    if tts is None:
        tts = TTS("tts_models/multilingual/multi-dataset/xtts_v2")
    return tts


def _rm(path: Path) -> None:
    try:
        path.unlink(missing_ok=True)
    except OSError:
        pass


@app.middleware("http")
async def token_guard(request: Request, call_next):
    required = os.environ.get("SPACE_TOKEN", "")
    if required and request.method == "POST":
        auth = request.headers.get("authorization", "")
        if auth != f"Bearer {required}":
            return JSONResponse({"error": "Unauthorized"}, status_code=401)
    return await call_next(request)


@app.get("/health")
def health():
    return {"ok": True}


@app.post("/synthesize")
async def synthesize(
    text: str = Form(...),
    language: str = Form("hi"),
    sample: UploadFile = File(...),
):
    uid = uuid.uuid4().hex
    p_in = CACHE / f"s-{uid}.wav"
    p_out = CACHE / f"o-{uid}.wav"
    try:
        p_in.write_bytes(await sample.read())
        model().tts_to_file(
            text=text,
            speaker_wav=str(p_in),
            language=language,
            file_path=str(p_out),
        )
        if not p_out.exists() or p_out.stat().st_size < 1_000:
            return JSONResponse({"error": "synthesis produced no audio"}, status_code=500)
        return FileResponse(
            str(p_out),
            media_type="audio/wav",
            filename="cloned.wav",
            background=BackgroundTask(
                # response stream hone ke baad tmp saaf — upload bhi
                _rm_all,
                p_in,
                p_out,
            ),
        )
    except Exception as e:  # noqa: BLE001 — koi bhi failure clean JSON, crash nahi
        _rm(p_in)
        _rm(p_out)
        return JSONResponse({"error": str(e)}, status_code=500)


def _rm_all(*paths: Path) -> None:
    for p in paths:
        _rm(p)
