import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { Command } from '../lib/parser';
import { assistantModel, modelLabel, type AiStatus } from '../lib/assistant';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import { playSfx } from '../lib/sounds';
import { Avatar, type Mood } from './Avatar';
import { Highlight } from './Highlight';

export interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  /** ข้อความล้วน — ใช้เป็นประวัติแชทที่ส่งให้ AI และให้ผู้ช่วยอ่านออกเสียง */
  text: string;
  /** ข้อความที่แสดง ถ้าต่างจาก text (เช่น มีตัวหนา) */
  body?: ReactNode;
  /** คำสั่งที่ตัวแยกคำสั่งพื้นฐานเข้าใจ ใช้ไฮไลต์ข้อความของผู้ใช้ */
  cmd?: Command;
  tone?: 'ok' | 'err' | '';
}

const AI_SUGGESTIONS = [
  'พรุ่งนี้มีงานอะไรบ้าง',
  'ลงตารางประชุมทีมการตลาดวันศุกร์บ่ายสอง',
  'สัปดาห์นี้วันไหนว่างช่วงเช้า',
  'ช่วยแบ่งงานเตรียมพรีเซนต์ลงตารางสามวันข้างหน้า',
];
const RULE_SUGGESTIONS = [
  'พรุ่งนี้บ่ายสามโมงประชุมทีมการตลาด',
  'นัดหมอฟันวันศุกร์ 10 โมงครึ่ง',
  'วันที่ 15 ส่งรายงานประจำเดือน ด่วน',
  'เลื่อนประชุมทีมการตลาดไปวันจันทร์ 9 โมง',
];

interface Voice {
  supported: boolean;
  speaking: boolean;
  /** Muki ไม่พูด (ปิดเสียงพูด หรือปิดทุกเสียง) */
  muted: boolean;
  /** ปิดทุกเสียง รวมเสียงเอฟเฟกต์ */
  sfxMuted: boolean;
  missingVoice: boolean;
  /** เปิด/ปิดเสียงพูดของ Muki */
  onToggleMute: () => void;
  /** หยุดผู้ช่วยพูดก่อนเปิดไมค์ ไม่ให้ไมค์ได้ยินเสียงตัวเอง */
  onListenStart: () => void;
}

interface Props {
  messages: ChatMsg[];
  aiStatus: AiStatus;
  busy: boolean;
  undoId: string | null;
  voice: Voice;
  onSend: (text: string) => void;
  onError: (message: string) => void;
  onUndo: () => void;
  onClear: () => void;
}

export function AssistantPanel({ messages, aiStatus, busy, undoId, voice, onSend, onError, onUndo, onClear }: Props) {
  const [typed, setTyped] = useState('');
  const send = useCallback((text: string) => { if (!busy) onSend(text); }, [busy, onSend]);
  const { supported, listening, interim, toggle } = useSpeechRecognition({ onFinal: send, onError });
  const { onListenStart, sfxMuted } = voice;
  const scroller = useRef<HTMLDivElement>(null);
  const ai = aiStatus === 'ready';

  const toggleMic = useCallback(() => {
    if (!listening) {
      onListenStart();
      if (!sfxMuted) playSfx('listen');
    }
    toggle();
  }, [listening, sfxMuted, onListenStart, toggle]);

  // กด Space เพื่อเริ่ม/หยุดฟัง (เมื่อไม่ได้โฟกัสช่องพิมพ์หรือปุ่ม)
  useEffect(() => {
    if (!supported) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' && e.target === document.body) { e.preventDefault(); toggleMic(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [supported, toggleMic]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' });
  }, [messages.length, interim, busy]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = typed.trim();
    if (!v || busy) return;
    send(v);
    setTyped('');
  };

  const last = messages[messages.length - 1];
  const mood: Mood = listening || interim
    ? 'listening'
    : last?.role === 'assistant' && last.tone === 'ok' ? 'happy' : last?.tone === 'err' ? 'sad' : 'idle';

  const status = !supported
    ? 'เบราว์เซอร์นี้รับเสียงไม่ได้ พิมพ์แทนได้'
    : listening ? 'กำลังฟัง… หยุดพูดแล้วจะส่งให้อัตโนมัติ'
      : busy ? 'กำลังคิด…'
        : ai ? `${modelLabel(assistantModel()) || 'AI'} · ถามหรือสั่งงานได้ทุกเรื่องในตาราง` : 'โหมดคำสั่งพื้นฐาน';

  return (
    <aside className="assistant" aria-label="ผู้ช่วย">
      <header className="assistant-head">
        <Avatar mood={mood} speaking={voice.speaking && !voice.muted} />
        <div className="who">
          <strong>Muki</strong>
          <span>{status}</span>
        </div>
        {messages.length > 0 && (
          <button type="button" className="icon-btn" onClick={onClear} aria-label="เริ่มบทสนทนาใหม่" title="เริ่มบทสนทนาใหม่">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5" /><path d="M4 4v4.5h4.5" /></svg>
          </button>
        )}
        <button
          type="button"
          className="icon-btn"
          onClick={voice.onToggleMute}
          disabled={!voice.supported}
          aria-pressed={voice.muted}
          aria-label={voice.muted ? 'เปิดเสียงพูดของ Muki' : 'ปิดเสียงพูดของ Muki'}
          title={voice.supported ? (voice.muted ? 'เปิดเสียงพูดของ Muki' : 'ปิดเสียงพูดของ Muki') : 'เบราว์เซอร์นี้อ่านออกเสียงไม่ได้'}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M11 5 6 9H3v6h3l5 4z" />
            {voice.muted || !voice.supported
              ? <><path d="m22 9-6 6" /><path d="m16 9 6 6" /></>
              : <><path d="M15.5 8.5a5 5 0 0 1 0 7" /><path d="M18.5 5.5a9 9 0 0 1 0 13" /></>}
          </svg>
        </button>
      </header>

      <div className="chat" ref={scroller} aria-live="polite">
        {messages.length === 0 && (
          <div className="chat-welcome">
            <div className="line">
              <Avatar size="sm" frame="circle" live={false} />
              <p>
                สวัสดีเมี้ยว หนูชื่อ Muki (มุกิ){' '}
                {ai ? 'ถามเรื่องตารางหรือให้ช่วยลงงานได้เลยนะเมี้ยว' : 'บอกงานที่อยากให้จด แล้วหนูจะลงตารางให้เมี้ยว'}
              </p>
            </div>
            <div className="suggest">
              {(ai ? AI_SUGGESTIONS : RULE_SUGGESTIONS).map((s) => (
                <button key={s} type="button" onClick={() => send(s)} disabled={busy}>{s}</button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className={`msg ${m.role}`} data-tone={m.tone || undefined}>
            {m.role === 'assistant' && <Avatar size="sm" frame="circle" live={false} />}
            <div className="bubble">{m.cmd ? <Highlight cmd={m.cmd} /> : m.body ?? m.text}</div>
            {m.id === undoId && (
              <button type="button" className="undo" onClick={onUndo}>ย้อนกลับการเปลี่ยนแปลงนี้</button>
            )}
          </div>
        ))}
        {interim && <div className="msg user interim"><div className="bubble">{interim}</div></div>}
        {busy && (
          <div className="msg assistant typing" aria-label="ผู้ช่วยกำลังคิด">
            <Avatar size="sm" frame="circle" live={false} />
            <div className="bubble"><i /><i /><i /></div>
          </div>
        )}
      </div>

      {voice.missingVoice && !voice.muted && (
        <p className="voice-note">เครื่องนี้ไม่มีเสียงอ่านภาษาไทย ติดตั้งได้ในการตั้งค่าเสียงพูดของระบบ</p>
      )}

      <form className="composer" onSubmit={submit}>
        <button
          className={'mic' + (listening ? ' listening' : '')}
          type="button"
          aria-label={listening ? 'หยุดฟัง' : 'พูดกับผู้ช่วย (กด Space)'}
          disabled={!supported || busy}
          onClick={toggleMic}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10a7 7 0 0 0 14 0" /><path d="M12 17v4" /><path d="M8 21h8" />
          </svg>
        </button>
        <input
          aria-label="พิมพ์ข้อความถึงผู้ช่วย"
          placeholder={ai ? 'ถามหรือสั่งงานผู้ช่วย…' : 'พิมพ์คำสั่ง เช่น พรุ่งนี้ 10 โมง ประชุม'}
          autoComplete="off"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
        <button type="submit" className="send" disabled={busy || !typed.trim()} aria-label="ส่ง">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6" /></svg>
        </button>
      </form>
    </aside>
  );
}
