"""Local Thai TTS server for voice-planner.

Model: wayu-ai/wayu-paxa-tts-edge (weights CC-BY-NC-4.0 — non-commercial use only).
Run:   uv run uvicorn server:app --port 8765

ตัวเปลี่ยนเสียงต่อหลัง Wayu (เลือกได้ต่อคำขอ):
- Parselmouth (Praat "Change gender"): เลื่อนระดับเสียงและ formant เบาและเร็ว
- RVC (infer-rvc-python): เปลี่ยนเป็นเสียงจากโมเดลในโฟลเดอร์ voices/<ชื่อ>/ (ไฟล์ .pth และ .index)
  รันในโปรเซสแยก (rvc_worker.py) เพราะ faiss กับ torch อยู่โปรเซสเดียวกันแล้วค้าง
  ต้องมีโมเดลพื้นฐาน models/rmvpe.pt (ดาวน์โหลดจาก lj1995/VoiceConversionWebUI) ส่วน HuBERT โหลดจาก Hugging Face เอง
"""

from __future__ import annotations

import io
import multiprocessing as mp
import os
import threading
from functools import lru_cache
from pathlib import Path

import numpy as np
import parselmouth
import soundfile as sf
from fastapi import FastAPI, HTTPException
from fastapi.responses import Response
from parselmouth.praat import call
from pydantic import BaseModel, Field
from wayu_tts import ThaiTTS

import rvc_worker

MODEL_ID = os.environ.get("TTS_MODEL", "wayu-ai/wayu-paxa-tts-edge")
DEFAULT_VOICE = os.environ.get("TTS_VOICE", "f_young_clear")
HERE = Path(__file__).parent
VOICES_DIR = HERE / "voices"
RMVPE_PATH = HERE / "models" / "rmvpe.pt"

app = FastAPI(title="voice-planner TTS")
tts = ThaiTTS.from_pretrained(MODEL_ID)
lock = threading.Lock()  # the model is not guaranteed thread-safe
rvc_lock = threading.Lock()  # worker รับงานทีละชิ้น


class SpeakRequest(BaseModel):
    text: str = Field(min_length=1, max_length=1000)
    voice: str | None = None
    speed: float = Field(default=1.0, ge=0.5, le=2.0)
    # ตัวเปลี่ยนเสียง (Praat ผ่าน Parselmouth) ค่าเริ่มต้นคือไม่เปลี่ยนเสียงเลย
    pitch: float = Field(default=0.0, ge=-6.0, le=12.0, description="เลื่อนระดับเสียง (semitone)")
    formant: float = Field(default=1.0, ge=0.8, le=1.5, description="อัตราเลื่อน formant: มากกว่า 1 เสียงเล็กและใสขึ้น")
    # RVC: ชื่อโฟลเดอร์ใน voices/ ถ้าใส่ จะแปลงเสียงด้วยโมเดลนั้นแทน Parselmouth
    rvc: str | None = Field(default=None, max_length=100)
    rvc_pitch: int = Field(default=0, ge=-12, le=12, description="เลื่อนระดับเสียงตอนแปลง RVC (semitone)")


def change_voice(audio: np.ndarray, sr: int, pitch: float, formant: float) -> np.ndarray:
    """เลื่อนระดับเสียงและ formant ด้วยคำสั่ง "Change gender" ของ Praat
    formant ทำให้โทนเสียงเล็กลงเหมือนตัวเล็ก ส่วน pitch ทำให้แหลมขึ้น ใช้คู่กันจะได้เสียงน่ารักที่ยังเป็นธรรมชาติ"""
    if pitch == 0 and formant == 1:
        return audio
    snd = parselmouth.Sound(audio.astype(np.float64), sampling_frequency=sr)
    new_median = 0.0  # 0 = คงระดับเสียงเดิม
    if pitch:
        median = call(snd.to_pitch(), "Get quantile", 0, 0, 0.5, "Hertz")
        if median == median and median > 0:  # ไม่ใช่ NaN (เช่น ข้อความที่ไม่มีเสียงพูด)
            new_median = median * 2 ** (pitch / 12)
    # min/max pitch สำหรับวิเคราะห์ (Hz), formant ratio, pitch median ใหม่, pitch range factor, duration factor
    out = call(snd, "Change gender", 75, 600, formant, new_median, 1.0, 1.0)
    return np.clip(out.values[0], -1.0, 1.0)


# ---------- RVC ----------

def rvc_voices() -> dict[str, tuple[Path, Path | None]]:
    """โมเดล RVC ที่วางไว้: voices/<ชื่อ>/*.pth (+ *.index ถ้ามี)"""
    found: dict[str, tuple[Path, Path | None]] = {}
    if not VOICES_DIR.is_dir():
        return found
    for d in sorted(p for p in VOICES_DIR.iterdir() if p.is_dir()):
        pth = next(iter(sorted(d.glob("*.pth"))), None)
        if pth:
            found[d.name] = (pth, next(iter(sorted(d.glob("*.index"))), None))
    return found


RVC_TIMEOUT = 90  # วินาที: ครั้งแรกต้องโหลด HuBERT/RMVPE จึงเผื่อเวลาไว้
_worker: tuple[mp.Process, object] | None = None  # (โปรเซส, ปลายท่อฝั่งเซิร์ฟเวอร์)


def _stop_worker() -> None:
    global _worker
    if _worker:
        proc, _ = _worker
        proc.kill()
        proc.join(5)
    _worker = None


def _get_worker():
    """เปิด worker ครั้งแรกที่ต้องใช้ หรือเปิดใหม่ถ้าตัวเดิมตายไป"""
    global _worker
    if _worker and _worker[0].is_alive():
        return _worker[1]
    _stop_worker()
    ctx = mp.get_context("spawn")  # โปรเซสใหม่สะอาด ไม่ได้ torch/OpenMP ติดมาจากเซิร์ฟเวอร์หลัก
    parent, child = ctx.Pipe()
    proc = ctx.Process(target=rvc_worker.serve, args=(child, str(RMVPE_PATH)), daemon=True)
    proc.start()
    if not parent.poll(RVC_TIMEOUT) or parent.recv()[0] != "ready":
        proc.kill()
        raise HTTPException(503, "RVC worker failed to start")
    _worker = (proc, parent)
    return parent


def rvc_convert(audio: np.ndarray, sr: int, name: str, pitch: int) -> tuple[np.ndarray, int]:
    voices = rvc_voices()
    if name not in voices:
        raise HTTPException(400, f"unknown RVC voice {name!r}; available: {list(voices)}")
    if not RMVPE_PATH.is_file():
        raise HTTPException(500, "missing server/models/rmvpe.pt (see README)")
    pth, index = voices[name]
    with rvc_lock:
        conn = _get_worker()
        try:
            conn.send((audio.astype(np.float32), sr, f"{name}:{pitch}", str(pth), str(index) if index else "", pitch))
            if not conn.poll(RVC_TIMEOUT):
                raise TimeoutError
            status, out, out_sr = conn.recv()
        except (TimeoutError, EOFError, BrokenPipeError, OSError):
            _stop_worker()  # ค้างหรือตาย: ทิ้งแล้วเปิดใหม่ในคำขอถัดไป
            raise HTTPException(504, "RVC worker did not respond")
    if status != "ok":
        raise HTTPException(500, f"RVC failed: {out}")
    # infer-rvc-python คืนค่าเป็นสเกล int16
    return np.clip(np.asarray(out, dtype=np.float32) / 32768.0, -1.0, 1.0), int(out_sr)


@lru_cache(maxsize=128)
def synthesize(text: str, voice: str, speed: float, pitch: float, formant: float, rvc: str | None, rvc_pitch: int) -> bytes:
    with lock:
        audio = np.asarray(tts(text, voice=voice, speed=speed, seed=0))
    sr = tts.sample_rate
    if rvc:
        audio, sr = rvc_convert(audio, sr, rvc, rvc_pitch)
    else:
        audio = change_voice(audio, sr, pitch, formant)
    buf = io.BytesIO()
    sf.write(buf, audio, sr, format="WAV", subtype="PCM_16")
    return buf.getvalue()


def _prewarm_rvc() -> None:
    """ถ้ามีโมเดล RVC อยู่แล้ว เปิด worker และโหลดโมเดลพื้นฐานไว้ก่อน ประโยคแรกจะได้ไม่ต้องรอนาน"""
    if not (rvc_voices() and RMVPE_PATH.is_file()):
        return
    try:
        with rvc_lock:
            _get_worker()
    except Exception as e:  # ไม่ให้การเตรียมล่วงหน้าทำเซิร์ฟเวอร์ล้ม: คำขอจริงจะลองเปิดใหม่เอง
        print(f"RVC prewarm failed: {e}")


threading.Thread(target=_prewarm_rvc, daemon=True).start()


@app.get("/api/tts/health")
def health() -> dict:
    return {
        "ok": True, "model": MODEL_ID, "voice": DEFAULT_VOICE, "voices": tts.voices,
        "voiceChanger": True, "rvcVoices": list(rvc_voices()) if RMVPE_PATH.is_file() else [],
    }


@app.post("/api/tts")
def speak(req: SpeakRequest) -> Response:
    voice = req.voice or DEFAULT_VOICE
    if voice not in tts.voices:
        raise HTTPException(400, f"unknown voice {voice!r}; choose one of {tts.voices}")
    wav = synthesize(
        req.text.strip(), voice, round(req.speed, 2), round(req.pitch, 1), round(req.formant, 2),
        req.rvc or None, req.rvc_pitch,
    )
    return Response(wav, media_type="audio/wav")
