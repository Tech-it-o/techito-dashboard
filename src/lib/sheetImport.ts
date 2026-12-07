import { ymd } from './parser';
import { todayYmd, type BuiltinCategory, type Task } from './tasks';

/** นำเข้างานจาก Google Sheet ที่แชร์แบบ "ทุกคนที่มีลิงก์ดูได้"
 *  คอลัมน์ที่อ่าน: วันที่, หัวข้อ, ช่วงเวลา, ชื่อโจทย์ (ตามหัวตาราง ถ้าไม่เจอใช้ 4 คอลัมน์แรก) */

export interface ImportedTask {
  title: string;
  /** YYYY-MM-DD */
  date: string;
  category?: BuiltinCategory;
}

/** แปลงลิงก์ชีตเป็นลิงก์ดาวน์โหลด CSV ของแผ่นงานที่เปิดอยู่ (gid) */
export function sheetCsvUrl(input: string): string | null {
  const id = input.match(/\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/)?.[1];
  if (!id) return null;
  const gid = input.match(/[#&?]gid=(\d+)/)?.[1] ?? '0';
  return `https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=${gid}`;
}

/** อ่าน CSV ตามมาตรฐาน: รองรับเครื่องหมายคำพูด จุลภาค และขึ้นบรรทัดใหม่ในช่อง */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** "2 Nov" หรือ "2026-11-02": ถ้าไม่มีปี เลือกปีที่ทำให้วันที่ใกล้วันนี้ที่สุด */
export function parseSheetDate(value: string, today = new Date()): string | null {
  const v = value.trim();
  const iso = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) return ymd(new Date(+iso[1], +iso[2] - 1, +iso[3]));
  const m = v.match(/^(\d{1,2})\s+([A-Za-z]{3})/);
  if (!m) return null;
  const month = MONTHS.indexOf(m[2].toLowerCase());
  if (month < 0) return null;
  const y = today.getFullYear();
  const best = [y - 1, y, y + 1]
    .map((year) => new Date(year, month, +m[1]))
    .sort((a, b) => Math.abs(a.getTime() - today.getTime()) - Math.abs(b.getTime() - today.getTime()))[0];
  return ymd(best);
}

/** ช่วงเวลาในชีต → คำนำหน้าชื่องาน และหมวด */
function period(raw: string): { label: string; category?: BuiltinCategory } {
  const p = raw.trim();
  if (p.startsWith('การบ้')) return { label: 'การบ้าน', category: 'homework' }; // รองรับพิมพ์ผิดในชีต เช่น "การบ้นา"
  if (p === 'บ่าย' || p === 'เช้า' || p === 'ในคาบ') return { label: 'ในคาบ', category: 'class' };
  if (/quiz|ควิซ/i.test(p)) return { label: 'Quiz', category: 'quiz' };
  return { label: p };
}

export function sheetRowsToTasks(rows: string[][], today = new Date()): ImportedTask[] {
  if (!rows.length) return [];
  const header = rows[0].map((h) => h.trim());
  const col = (name: string, fallback: number) => {
    const i = header.indexOf(name);
    return i >= 0 ? i : fallback;
  };
  const cDate = col('วันที่', 0);
  const cTopic = col('หัวข้อ', 1);
  const cPeriod = col('ช่วงเวลา', 2);
  const cName = col('ชื่อโจทย์', 3);

  const out: ImportedTask[] = [];
  for (const r of rows.slice(1)) {
    const name = (r[cName] ?? '').trim();
    if (!name || name.startsWith('--')) continue; // แถวว่าง หรือ "-- เดี๋ยวมาเติม --"
    const date = parseSheetDate(r[cDate] ?? '', today);
    if (!date) continue;
    const topic = (r[cTopic] ?? '').trim();
    const { label, category } = period(r[cPeriod] ?? '');
    const title = `${label ? `${label}: ` : ''}${name}${topic ? ` (${topic})` : ''}`;
    out.push({ title, date, ...(category ? { category } : {}) });
  }
  return out;
}

/** เพิ่มเฉพาะงานที่ยังไม่มีในวิชานั้น (ชื่อและวันที่ตรงกัน) จึงดึงซ้ำได้โดยไม่ซ้ำและไม่ทับสถานะเสร็จ
 *  โจทย์ใหม่ที่วันที่ผ่านไปแล้วจะถูกทำเครื่องหมายเสร็จ เพื่อไม่ให้ขึ้นเป็นงานค้าง */
export function mergeImported(tasks: Task[], projectId: string, items: ImportedTask[], makeId: () => string, today = todayYmd()) {
  const seen = new Set(tasks.filter((t) => t.projectId === projectId).map((t) => `${t.date}|${t.title}`));
  const added: Task[] = [];
  let markedDone = 0;
  for (const it of items) {
    const key = `${it.date}|${it.title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const done = it.date < today;
    if (done) markedDone++;
    added.push({ id: makeId(), title: it.title, date: it.date, start: null, end: null, priority: false, done, projectId, ...(it.category ? { category: it.category } : {}) });
  }
  return { next: added.length ? [...tasks, ...added] : tasks, added: added.length, skipped: items.length - added.length, markedDone };
}
