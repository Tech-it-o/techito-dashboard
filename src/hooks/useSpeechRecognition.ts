import { useCallback, useEffect, useRef, useState } from 'react';

// Web Speech API ยังไม่มี type ใน lib.dom มาตรฐาน — ประกาศเท่าที่ใช้
interface SRAlternative { transcript: string }
interface SRResult { isFinal: boolean; 0: SRAlternative }
interface SREvent { resultIndex: number; results: ArrayLike<SRResult> }
interface SRErrorEvent { error: string }
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onresult: ((e: SREvent) => void) | null;
  onerror: ((e: SRErrorEvent) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type SRCtor = new () => SpeechRecognitionLike;

const getSR = (): SRCtor | undefined => {
  const w = window as unknown as { SpeechRecognition?: SRCtor; webkitSpeechRecognition?: SRCtor };
  return w.SpeechRecognition || w.webkitSpeechRecognition;
};

export const SPEECH_ERRORS: Record<string, string> = {
  'not-allowed': 'เบราว์เซอร์ไม่อนุญาตให้ใช้ไมค์ กดไอคอนกุญแจข้างแถบที่อยู่แล้วอนุญาตไมโครโฟน',
  'service-not-allowed': 'เบราว์เซอร์ไม่อนุญาตให้ใช้ไมค์ กดไอคอนกุญแจข้างแถบที่อยู่แล้วอนุญาตไมโครโฟน',
  'no-speech': 'ไม่ได้ยินเสียง ลองกดไมค์แล้วพูดอีกครั้ง',
  'audio-capture': 'ไม่พบไมโครโฟนในเครื่อง',
  network: 'การรู้จำเสียงต้องใช้อินเทอร์เน็ต ตรวจสอบการเชื่อมต่อแล้วลองใหม่',
};

interface Options {
  lang?: string;
  onFinal: (text: string) => void;
  onError?: (message: string) => void;
}

export function useSpeechRecognition({ lang = 'th-TH', onFinal, onError }: Options) {
  const [supported] = useState(() => !!getSR());
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const handlers = useRef({ onFinal, onError });
  useEffect(() => { handlers.current = { onFinal, onError }; });

  useEffect(() => {
    const SR = getSR();
    if (!SR) return;
    const rec = new SR();
    rec.lang = lang;
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    rec.onstart = () => setListening(true);
    rec.onend = () => { setListening(false); setInterim(''); };
    rec.onresult = (e) => {
      let finalText = '';
      let partial = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText += r[0].transcript; else partial += r[0].transcript;
      }
      if (finalText) { setInterim(''); handlers.current.onFinal(finalText.trim()); }
      else setInterim(partial);
    };
    rec.onerror = (e) => {
      const msg = SPEECH_ERRORS[e.error];
      if (msg) handlers.current.onError?.(msg);
    };
    recRef.current = rec;
    return () => { rec.abort(); recRef.current = null; };
  }, [lang]);

  const toggle = useCallback(() => {
    const rec = recRef.current;
    if (!rec) return;
    if (listening) rec.stop();
    else try { rec.start(); } catch { /* already started */ }
  }, [listening]);

  return { supported, listening, interim, toggle };
}
