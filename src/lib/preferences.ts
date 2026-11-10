/** ค่าที่ผู้ใช้ตั้งเองในหน้าตั้งค่า เก็บใน localStorage ของเบราว์เซอร์ */

export type ClickEffect = 'stamp' | 'sparkle';

export const CLICK_EFFECTS: { id: ClickEffect; label: string; hint: string }[] = [
  { id: 'stamp', label: 'ปั๊มอุ้งเท้า', hint: 'อุ้งเท้าแมวปั๊มลงตรงจุดที่คลิก แล้วค่อย ๆ จาง' },
  { id: 'sparkle', label: 'ประกายอนิเมะ', hint: 'ดาวสี่แฉกหมุนวาบพร้อมเส้นแสงรอบ ๆ' },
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
  try { localStorage.setItem(CLICK_EFFECT_KEY, v); } catch { /* ignore */ }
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
