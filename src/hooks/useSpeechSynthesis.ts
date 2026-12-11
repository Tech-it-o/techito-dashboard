import { useCallback, useEffect, useRef, useState } from 'react';
import { voiceEffectParams } from '../lib/preferences';

/**
 * เสียงพูดของผู้ช่วย มี 2 ระบบ:
 *  1. "wayu"    — เซิร์ฟเวอร์ TTS ในเครื่อง (server/, โมเดล wayu-ai/wayu-paxa-tts-edge) ผ่าน /api/tts
 *  2. "browser" — speechSynthesis ของเบราว์เซอร์ ใช้เมื่อเซิร์ฟเวอร์ไม่ได้เปิดหรือสังเคราะห์เสียงไม่สำเร็จ
 */

export type Engine = 'wayu' | 'browser' | 'none';

/** เสียงของ Wayu-Paxa-TTS-Edge ที่ใช้ (ดูรายชื่อทั้งหมดใน server/README หรือ GET /api/tts/health) */
export const WAYU_VOICE = 'f_young_warm';
export const WAYU_SPEED = 0.8;

/** โทนเสียงของเบราว์เซอร์ — ค่าเริ่มต้น (pitch 0–2, rate 0.1–10) */
export const VOICE_STYLE = { pitch: 1, rate: 1 };

/** ค่าตัวเปลี่ยนเสียงที่ส่งไปกับ /api/tts ตามเสียงที่เลือก */
function effectBody(fx: ReturnType<typeof voiceEffectParams>, rvcVoices: string[]) {
  if (fx.rvc) return rvcVoices.length ? { rvc: rvcVoices[0], rvc_pitch: 0 } : {};
  return { pitch: fx.pitch, formant: fx.formant };
}

const browserSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

/** เลือกเสียงที่ตรงภาษา: ตรง lang เป๊ะก่อน แล้วค่อยตรงแค่ภาษา */
function pickVoice(lang: string): SpeechSynthesisVoice | null {
  const norm = (s: string) => s.replace('_', '-').toLowerCase();
  const voices = speechSynthesis.getVoices();
  return (
    voices.find((v) => norm(v.lang) === norm(lang)) ??
    voices.find((v) => norm(v.lang).startsWith(norm(lang).slice(0, 2))) ??
    null
  );
}

export function useSpeechSynthesis(lang = 'th-TH') {
  const [speaking, setSpeaking] = useState(false);
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(null);
  const [voicesLoaded, setVoicesLoaded] = useState(false);
  const [serverReady, setServerReady] = useState(false);
  const [rvcVoices, setRvcVoices] = useState<string[]>([]);
  const timer = useRef<number | undefined>(undefined);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // ตรวจว่าเซิร์ฟเวอร์ TTS เปิดอยู่ไหม
  useEffect(() => {
    const ctrl = new AbortController();
    fetch('/api/tts/health', { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { setServerReady(!!j?.ok); setRvcVoices(Array.isArray(j?.rvcVoices) ? j.rvcVoices : []); })
      .catch(() => setServerReady(false));
    return () => ctrl.abort();
  }, []);

  // เสียงสำรองของเบราว์เซอร์
  useEffect(() => {
    if (!browserSupported) return;
    const update = () => {
      setVoicesLoaded(speechSynthesis.getVoices().length > 0);
      setVoice(pickVoice(lang));
    };
    update();
    speechSynthesis.addEventListener('voiceschanged', update);
    return () => speechSynthesis.removeEventListener('voiceschanged', update);
  }, [lang]);

  const stopAll = useCallback(() => {
    window.clearTimeout(timer.current);
    abortRef.current?.abort();
    abortRef.current = null;
    const a = audioRef.current;
    if (a) {
      a.pause();
      URL.revokeObjectURL(a.src);
      audioRef.current = null;
    }
    if (browserSupported) speechSynthesis.cancel();
  }, []);

  useEffect(() => () => stopAll(), [stopAll]);

  const speakBrowser = useCallback((text: string, delay: number) => {
    if (!browserSupported) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    if (voice) u.voice = voice;
    u.pitch = Math.min(2, VOICE_STYLE.pitch * voiceEffectParams().browserPitch);
    u.rate = VOICE_STYLE.rate;
    u.onstart = () => setSpeaking(true);
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    timer.current = window.setTimeout(() => speechSynthesis.speak(u), delay);
  }, [lang, voice]);

  /** พูดข้อความ; delay (ms) เผื่อให้เสียงเอฟเฟกต์เล่นจบก่อน */
  const speak = useCallback((text: string, delay = 0) => {
    if (!text) return;
    stopAll();
    setSpeaking(false);
    if (!serverReady) return speakBrowser(text, delay);

    const startedAt = performance.now();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // อ่านเสียงที่เลือกในหน้าตั้งค่าทุกครั้ง เปลี่ยนแล้วมีผลกับประโยคถัดไปทันที
      // เลือก RVC แต่เซิร์ฟเวอร์ไม่มีโมเดล: ใช้เสียงปกติแทน
      body: JSON.stringify({ text, voice: WAYU_VOICE, speed: WAYU_SPEED, ...effectBody(voiceEffectParams(), rvcVoices) }),
      signal: ctrl.signal,
    })
      .then((r) => {
        if (!r.ok) throw new Error(`TTS ${r.status}`);
        return r.blob();
      })
      .then((blob) => {
        if (ctrl.signal.aborted) return;
        const audio = new Audio(URL.createObjectURL(blob));
        audioRef.current = audio;
        audio.onplay = () => setSpeaking(true);
        audio.onended = audio.onerror = audio.onpause = () => setSpeaking(false);
        const wait = Math.max(0, delay - (performance.now() - startedAt));
        timer.current = window.setTimeout(() => {
          audio.play().catch(() => setSpeaking(false));
        }, wait);
      })
      .catch((e: unknown) => {
        if (ctrl.signal.aborted) return;
        console.warn('Wayu TTS failed, falling back to browser voice', e);
        speakBrowser(text, 0);
      });
  }, [serverReady, rvcVoices, speakBrowser, stopAll]);

  const cancel = useCallback(() => {
    stopAll();
    setSpeaking(false);
  }, [stopAll]);

  const engine: Engine = serverReady ? 'wayu' : browserSupported ? 'browser' : 'none';

  return {
    supported: engine !== 'none',
    engine,
    speaking,
    speak,
    cancel,
    /** โมเดล RVC ที่เซิร์ฟเวอร์ TTS มีให้ใช้ (ชื่อโฟลเดอร์ใน server/voices/) */
    rvcVoices,
    /** ใช้เสียงเบราว์เซอร์อยู่ แต่เครื่องไม่มีเสียงภาษาไทย */
    missingVoice: engine === 'browser' && voicesLoaded && !voice,
  };
}
