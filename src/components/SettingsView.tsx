import { useState } from 'react';
import {
  CLICK_EFFECTS, MOTION_PREFS, VOICE_EFFECTS, getClickEffect, getCursorTrail, getDecor, getMotionPref, getVoiceEffect,
  setClickEffect, setCursorTrail, setDecor, setMotionPref, setVoiceEffect,
  type ClickEffect, type MotionPref, type VoiceEffect,
} from '../lib/preferences';
import { useMotionReduced, useSystemReduced } from '../lib/motion';
import { WALK_CAT_EVENT } from '../lib/celebrate';
import { GoogleSync } from './GoogleSync';

const CLICK_ICON: Record<ClickEffect, string> = {
  stamp: 'M12 21c-3.3 0-6-1.8-6-4.2S8.7 12 12 12s6 2.4 6 4.8S15.3 21 12 21ZM5 12.5a2 2.5 0 1 0 0-.1M9 8a2 2.5 0 1 0 0-.1M15 8a2 2.5 0 1 0 0-.1M19 12.5a2 2.5 0 1 0 0-.1',
  sparkle: 'M12 2c.6 5 2 6.4 7 7-5 .6-6.4 2-7 7-.6-5-2-6.4-7-7 5-.6 6.4-2 7-7Zm7 12c.3 2.2.8 2.7 3 3-2.2.3-2.7.8-3 3-.3-2.2-.8-2.7-3-3 2.2-.3 2.7-.8 3-3Z',
  none: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 2.2a6.8 6.8 0 0 1 5.4 10.9L7.9 6.6A6.8 6.8 0 0 1 12 5.2Zm-5.4 2.7 9.5 9.5A6.8 6.8 0 0 1 6.6 7.9Z',
};

const MOTION_ICON: Record<MotionPref, string> = {
  system: 'M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-6v2h3v2H7v-2h3v-2H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm1 2v8h14V7H5Z',
  full: 'M13 2 4 14h7l-1 8 9-12h-7l1-8Z',
  reduced: 'M7 5h3v14H7V5Zm7 0h3v14h-3V5Z',
};

const VOICE_ICON: Record<VoiceEffect, string> = {
  normal: 'M4 9h4l5-4v14l-5-4H4V9Zm12 .5a4 4 0 0 1 0 5M18.5 7a7.5 7.5 0 0 1 0 10',
  cute: 'M12 3c.5 4 1.6 5.2 5.5 5.7-3.9.6-5 1.8-5.5 5.8-.5-4-1.6-5.2-5.5-5.8C10.4 8.2 11.5 7 12 3Zm6 11c.3 2 .8 2.5 2.8 2.8-2 .3-2.5.8-2.8 2.8-.3-2-.8-2.5-2.8-2.8 2-.3 2.5-.8 2.8-2.8ZM6 15c.2 1.4.6 1.8 2 2-1.4.2-1.8.6-2 2-.2-1.4-.6-1.8-2-2 1.4-.2 1.8-.6 2-2Z',
  kitten: 'M4 20V9.5L5.5 4 10 7.5h4L18.5 4 20 9.5V20H4Zm4.5-7.5a1 1 0 1 0 0 .01M15.5 12.5a1 1 0 1 0 0 .01M10.5 16q1.5 1.2 3 0',
  rvc: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Zm-6.5 9a6.5 6.5 0 0 0 13 0M12 18.5V21M3 9.5h1.5M19.5 9.5H21M3 13h1M20 13h1',
};

/** ประโยคที่ใช้ลองฟังเสียง */
const VOICE_SAMPLE = 'สวัสดีเมี้ยว หนูชื่อมุกิ วันนี้มีอะไรให้ช่วยไหมเมี้ยว';

interface Props {
  muted: boolean;
  onToggleMute: () => void;
  /** เสียงพูดของ Muki เปิดอยู่ไหม (แยกจากปิดทุกเสียง) */
  mukiVoice: boolean;
  onMukiVoice: (on: boolean) => void;
  /** ระบบเสียงที่ใช้อยู่: wayu = เซิร์ฟเวอร์ TTS ในเครื่อง (ปรับเสียงได้เต็มที่) browser = เสียงเบราว์เซอร์ */
  voiceEngine: 'wayu' | 'browser' | 'none';
  /** โมเดล RVC ที่เซิร์ฟเวอร์มี: ตัวเลือก RVC แสดงเฉพาะเมื่อมีอย่างน้อยหนึ่งโมเดล */
  rvcVoices: string[];
  onPreviewVoice: (text: string) => void;
}

interface ChoiceProps<T extends string> {
  name: string;
  value: T;
  options: { id: T; label: string; hint: string }[];
  icons: Record<T, string>;
  onChange: (v: T) => void;
  extra?: (id: T) => string | null;
}

function Choices<T extends string>({ name, value, options, icons, onChange, extra }: ChoiceProps<T>) {
  return (
    <div className="effect-options">
      {options.map((o) => (
        <label key={o.id} className={'effect-option' + (value === o.id ? ' selected' : '')}>
          <input type="radio" name={name} value={o.id} checked={value === o.id} onChange={() => onChange(o.id)} />
          <svg className="effect-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={icons[o.id]} fillRule="evenodd" /></svg>
          <span>
            <strong>{o.label}</strong>
            <small>{extra?.(o.id) ?? o.hint}</small>
          </span>
        </label>
      ))}
    </div>
  );
}

function Toggle({ label, hint, checked, onChange, disabledNote }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void; disabledNote?: string | null }) {
  return (
    <label className="setting-switch">
      <span>
        <strong>{label}</strong>
        <small>{disabledNote ?? hint}</small>
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <i aria-hidden="true" />
    </label>
  );
}

export function SettingsView({ muted, onToggleMute, mukiVoice, onMukiVoice, voiceEngine, rvcVoices, onPreviewVoice }: Props) {
  const [motion, setMotion] = useState<MotionPref>(getMotionPref);
  const [effect, setEffect] = useState<ClickEffect>(getClickEffect);
  const [trail, setTrail] = useState(getCursorTrail);
  const [decor, setDecorState] = useState(getDecor);
  const [voiceFx, setVoiceFx] = useState<VoiceEffect>(getVoiceEffect);
  const reduced = useMotionReduced();
  const systemReduced = useSystemReduced();
  const why = motion === 'reduced' ? 'ตั้งภาพเคลื่อนไหวเป็น "ลดลง"' : 'เครื่องนี้ตั้งให้ลดการเคลื่อนไหว';
  const offNote = reduced ? `ปิดอยู่เพราะ${why}` : null;

  return (
    <section className="view settings" aria-label="ตั้งค่า">
      <div className="view-head">
        <h1>ตั้งค่า</h1>
      </div>
      <p className="setting-hint">ทุกค่าใช้ได้ทันทีและจำไว้ในเบราว์เซอร์เครื่องนี้</p>

      <GoogleSync />

      <fieldset className="setting-group">
        <legend>ภาพเคลื่อนไหว</legend>
        <Choices
          name="motion" value={motion} options={MOTION_PREFS} icons={MOTION_ICON}
          onChange={(v) => { setMotionPref(v); setMotion(v); }}
          extra={(id) => (id === 'system' ? `เครื่องนี้${systemReduced ? 'ตั้งให้ลดการเคลื่อนไหวไว้' : 'แสดงภาพเคลื่อนไหวตามปกติ'}` : null)}
        />
      </fieldset>

      <fieldset className="setting-group">
        <legend>เอฟเฟกต์</legend>
        <Toggle
          label="อุ้งเท้าตามเมาส์" hint="รอยอุ้งเท้าเล็ก ๆ ลอยตามตอนเลื่อนเมาส์"
          checked={trail} onChange={(v) => { setCursorTrail(v); setTrail(v); }} disabledNote={offNote}
        />
        <Toggle
          label="ของตกแต่งเคลื่อนไหว" hint="แมวนอนบนการ์ด &quot;วันนี้ไปถึงไหน&quot; และแมวที่เดินผ่านขอบจอเป็นครั้งคราว"
          checked={decor} disabledNote={reduced ? `แมวเดินผ่านปิดอยู่เพราะ${why} แมวบนการ์ดยังอยู่แต่ไม่ขยับ` : null}
          onChange={(v) => {
            setDecor(v);
            setDecorState(v);
            // เพิ่งเปิด: ให้แมวเดินผ่านให้ดูทันที
            if (v) window.setTimeout(() => window.dispatchEvent(new Event(WALK_CAT_EVENT)), 600);
          }}
        />
        <Toggle
          label="เสียงพูดของ Muki" hint="Muki อ่านคำตอบออกเสียง (ปุ่มลำโพงในแผง Muki) ปิดแล้วเสียงคลิกและเอฟเฟกต์ยังดังอยู่"
          checked={mukiVoice && !muted} onChange={onMukiVoice}
          disabledNote={muted ? 'ตอนนี้ปิดทุกเสียงอยู่ เปิด "เสียงทั้งหมด" ก่อน' : null}
        />
        <Toggle label="เสียงทั้งหมด" hint="เสียงคลิก เสียงเอฟเฟกต์ และเสียงพูดของ Muki" checked={!muted} onChange={onToggleMute} />
      </fieldset>

      <fieldset className="setting-group">
        <legend>เสียงของ Muki</legend>
        <Choices
          name="voice-effect" value={voiceFx} icons={VOICE_ICON}
          options={VOICE_EFFECTS.filter((v) => !v.rvc || rvcVoices.length > 0)}
          extra={(id) => (id === 'rvc' && rvcVoices.length ? `ใช้โมเดล ${rvcVoices[0]} ตอบช้ากว่าแบบอื่นราว 1–2 วินาที` : null)}
          onChange={(v) => { setVoiceEffect(v); setVoiceFx(v); onPreviewVoice(VOICE_SAMPLE); }}
        />
        <div className="setting-row">
          <button type="button" className="text-btn" onClick={() => onPreviewVoice(VOICE_SAMPLE)} disabled={voiceEngine === 'none'}>ลองฟังเสียง</button>
          {voiceEngine === 'browser' && (
            <p className="setting-note">เซิร์ฟเวอร์เสียง (npm run tts) ปิดอยู่ ตอนนี้ใช้เสียงของเบราว์เซอร์ จึงปรับได้แค่ความแหลมของเสียง</p>
          )}
          {voiceEngine === 'none' && <p className="setting-note">เบราว์เซอร์นี้อ่านออกเสียงไม่ได้</p>}
          {voiceFx === 'rvc' && rvcVoices.length === 0 && (
            <p className="setting-note">เซิร์ฟเวอร์เสียงไม่มีโมเดล RVC แล้ว ตอนนี้ใช้เสียงปกติแทน</p>
          )}
        </div>
      </fieldset>

      <fieldset className="setting-group">
        <legend>เอฟเฟกต์ตอนคลิก</legend>
        <Choices name="click-effect" value={effect} options={CLICK_EFFECTS} icons={CLICK_ICON} onChange={(v) => { setClickEffect(v); setEffect(v); }} />
        {offNote && effect !== 'none' && <p className="setting-note">ตอนนี้ไม่แสดงเพราะ{why} แต่ยังเลือกเก็บไว้ได้</p>}
      </fieldset>

      <div className="effect-try" aria-hidden="true">คลิกหรือเลื่อนเมาส์ในกรอบนี้เพื่อลองเอฟเฟกต์</div>
    </section>
  );
}
