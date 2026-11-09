"""Local Thai TTS server for voice-planner.

Model: wayu-ai/wayu-paxa-tts-edge (weights CC-BY-NC-4.0 — non-commercial use only).
Run:   uv run uvicorn server:app --port 8765
"""

from __future__ import annotations

import io
import os
import threading
from functools import lru_cache

import soundfile as sf
from fastapi import FastAPI, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field
from wayu_tts import ThaiTTS

MODEL_ID = os.environ.get("TTS_MODEL", "wayu-ai/wayu-paxa-tts-edge")
DEFAULT_VOICE = os.environ.get("TTS_VOICE", "f_young_clear")

app = FastAPI(title="voice-planner TTS")
tts = ThaiTTS.from_pretrained(MODEL_ID)
lock = threading.Lock()  # the model is not guaranteed thread-safe



class SpeakRequest(BaseModel):
    text: str = Field(min_length=1, max_length=1000)
    voice: str | None = None
    speed: float = Field(default=1.0, ge=0.5, le=2.0)


@lru_cache(maxsize=128)
def synthesize(text: str, voice: str, speed: float) -> bytes:
    with lock:
        audio = tts(text, voice=voice, speed=speed, seed=0)
    buf = io.BytesIO()
    sf.write(buf, audio, tts.sample_rate, format="WAV", subtype="PCM_16")
    return buf.getvalue()


@app.get("/api/tts/health")
def health() -> dict:
    return {"ok": True, "model": MODEL_ID, "voice": DEFAULT_VOICE, "voices": tts.voices}


@app.post("/api/tts")
def speak(req: SpeakRequest) -> Response:
    voice = req.voice or DEFAULT_VOICE
    if voice not in tts.voices:
        raise HTTPException(400, f"unknown voice {voice!r}; choose one of {tts.voices}")
    wav = synthesize(req.text.strip(), voice, round(req.speed, 2))
    return Response(wav, media_type="audio/wav")
