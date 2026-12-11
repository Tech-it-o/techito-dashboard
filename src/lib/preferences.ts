/** ค่าที่ผู้ใช้ตั้งเองในหน้าตั้งค่า เก็บใน localStorage ของเบราว์เซอร์ */

/** ส่งทุกครั้งที่ค่าตั้งค่าเปลี่ยน ให้ส่วนที่ทำงานอยู่ (เช่น canvas เอฟเฟกต์) อ่านค่าใหม่ทันที */
export const PREFS_EVENT = 'muki:prefs';
const changed = () => window.dispatchEvent(new Event(PREFS_EVENT));

function readChoice<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return allowed.includes(v as T) ? (v as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, v: string) {
  try { localStorage.setItem(key, v); } catch { /* ignore */ }
  changed();
}

/** ภาพเคลื่อนไหว: ตามระบบ / เปิดทั้งหมด / ลดลง */
export type MotionPref = 'system' | 'full' | 'reduced';
export const MOTION_PREFS: { id: MotionPref; label: string; hint: string }[] = [
  { id: 'system', label: 'ตามระบบ', hint: 'ใช้ค่า "ลดการเคลื่อนไหว" ของเครื่องนี้' },
  { id: 'full', label: 'เปิดทั้งหมด', hint: 'แสดงทุกเอฟเฟกต์ แม้เครื่องจะตั้งให้ลดไว้' },
  { id: 'reduced', label: 'ลดลง', hint: 'ปิดม่าน ภาพเคลื่อนไหว และเอฟเฟกต์ทั้งหมด' },
];
const MOTION_KEY = 'voice-planner.motion';
export const getMotionPref = () => readChoice(MOTION_KEY, MOTION_PREFS.map((m) => m.id), 'system');
export const setMotionPref = (v: MotionPref) => write(MOTION_KEY, v);

/** ของตกแต่งเคลื่อนไหว: แมวบนการ์ดวันนี้ไปถึงไหน และแมวเดินผ่านขอบจอ */
const DECOR_KEY = 'voice-planner.decor';
export const getDecor = () => readChoice(DECOR_KEY, ['on', 'off'] as const, 'on') === 'on';
export const setDecor = (on: boolean) => write(DECOR_KEY, on ? 'on' : 'off');

/** เสียงของ Muki: ปรับเสียง TTS ด้วยตัวเปลี่ยนเสียง (Parselmouth ใน server/server.py)
 *  pitch = เลื่อนระดับเสียง (semitone) formant = ทำให้โทนเสียงเล็กลง browserPitch = ใช้เมื่อเซิร์ฟเวอร์ปิด (speechSynthesis) */
export type VoiceEffect = 'normal' | 'cute' | 'kitten' | 'rvc';
/** rvc = แปลงเสียงด้วยโมเดล RVC ในเครื่อง (server/voices/) แสดงในหน้าตั้งค่าเฉพาะเมื่อเซิร์ฟเวอร์มีโมเดล */
export const VOICE_EFFECTS: { id: VoiceEffect; label: string; hint: string; pitch: number; formant: number; browserPitch: number; rvc?: boolean }[] = [
  { id: 'normal', label: 'ปกติ', hint: 'เสียงเดิมของ Wayu ไม่ปรับอะไร', pitch: 0, formant: 1, browserPitch: 1 },
  { id: 'cute', label: 'น่ารัก', hint: 'แหลมขึ้นนิดหนึ่ง เสียงใสขึ้น', pitch: 3, formant: 1.1, browserPitch: 1.3 },
  { id: 'kitten', label: 'ลูกแมว', hint: 'แหลมและเล็กแบบน้องแมว', pitch: 5, formant: 1.18, browserPitch: 1.5 },
  { id: 'rvc', label: 'โมเดล RVC', hint: 'เปลี่ยนเป็นเสียงจากโมเดลในเครื่อง', pitch: 0, formant: 1, browserPitch: 1.3, rvc: true },
];
const VOICE_EFFECT_KEY = 'voice-planner.voiceEffect';
export const getVoiceEffect = () => readChoice(VOICE_EFFECT_KEY, VOICE_EFFECTS.map((v) => v.id), 'cute');
export const setVoiceEffect = (v: VoiceEffect) => write(VOICE_EFFECT_KEY, v);
export const voiceEffectParams = () => VOICE_EFFECTS.find((v) => v.id === getVoiceEffect()) ?? VOICE_EFFECTS[0];

/** อุ้งเท้าตามเมาส์ */
const TRAIL_KEY = 'voice-planner.cursorTrail';
export const getCursorTrail = () => readChoice(TRAIL_KEY, ['on', 'off'] as const, 'on') === 'on';
export const setCursorTrail = (on: boolean) => write(TRAIL_KEY, on ? 'on' : 'off');

export type ClickEffect = 'stamp' | 'sparkle' | 'none';

export const CLICK_EFFECTS: { id: ClickEffect; label: string; hint: string }[] = [
  { id: 'stamp', label: 'ปั๊มอุ้งเท้า', hint: 'อุ้งเท้าแมวปั๊มลงตรงจุดที่คลิก แล้วค่อย ๆ จาง' },
  { id: 'sparkle', label: 'ประกายอนิเมะ', hint: 'ดาวสี่แฉกหมุนวาบพร้อมเส้นแสงรอบ ๆ' },
  { id: 'none', label: 'ไม่มี', hint: 'คลิกแล้วไม่มีภาพ แต่ยังมีเสียงคลิก' },
];

const CLICK_EFFECT_KEY = 'voice-planner.clickEffect';
const DEFAULT_CLICK_EFFECT: ClickEffect = 'stamp';

export function getClickEffect(): ClickEffect {
  try {
    const v = localStorage.getItem(CLICK_EFFECT_KEY);
    return CLICK_EFFECTS.some((e) => e.id === v) ? (v as ClickEffect) : DEFAULT_CLICK_EFFECT;
  } catch {
    return DEFAULT_CLICK_EFFECT;
  }
}

export function setClickEffect(v: ClickEffect) {
  write(CLICK_EFFECT_KEY, v);
}

/** ลิงก์ Google Sheet ที่เชื่อมกับแต่ละวิชา/โปรเจกต์ (id → url)
 *  เก็บแยกจากข้อมูลโปรเจกต์ เพราะเซิร์ฟเวอร์ผู้ช่วย AI จะคืนเฉพาะฟิลด์ที่มันรู้จัก */
const SHEET_SOURCES_KEY = 'voice-planner.sheetSources';

function readSheetSources(): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(SHEET_SOURCES_KEY) ?? '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

export function getSheetSource(projectId: string): string | null {
  return readSheetSources()[projectId] ?? null;
}

export function setSheetSource(projectId: string, url: string | null) {
  const all = readSheetSources();
  if (url) all[projectId] = url; else delete all[projectId];
  try { localStorage.setItem(SHEET_SOURCES_KEY, JSON.stringify(all)); } catch { /* ignore */ }
}

/** หมวดในการ์ด Task วันนี้ที่ผู้ใช้เปิดค้างไว้ ('other' = ไม่ระบุหมวด) */
const OPEN_CATEGORIES_KEY = 'voice-planner.dashOpenCategories';

export function getOpenCategories(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(OPEN_CATEGORIES_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function setOpenCategories(keys: string[]) {
  try { localStorage.setItem(OPEN_CATEGORIES_KEY, JSON.stringify(keys)); } catch { /* ignore */ }
}

/** วันล่าสุด (YYYY-MM-DD) ที่ฉลองทำครบทุกงานไปแล้ว: ฉลองได้วันละครั้ง */
const CELEBRATED_KEY = 'voice-planner.celebratedDay';

export function getCelebratedDay(): string | null {
  try { return localStorage.getItem(CELEBRATED_KEY); } catch { return null; }
}

export function setCelebratedDay(day: string) {
  try { localStorage.setItem(CELEBRATED_KEY, day); } catch { /* ignore */ }
}
