import { addDays, fmtTime, fromYmd, ymd } from './parser';

export interface Task {
  id: string;
  title: string;
  /** YYYY-MM-DD */
  date: string;
  start: number | null;
  end: number | null;
  priority: boolean;
  done: boolean;
  sample?: boolean;
  /** วิชาหรือโปรเจกต์ที่งานนี้อยู่ (ดู lib/projects.ts) */
  projectId?: string;
  /** เดดไลน์ (วันกำหนดส่ง) YYYY-MM-DD ถ้ามี ต่างจาก date ซึ่งเป็นวันที่ลงตาราง */
  due?: string;
}

const STORE = 'voice-planner.tasks.v1';

export const uid = () => Math.random().toString(36).slice(2, 10);
export const todayYmd = () => ymd(new Date());
export const thaiDate = (d: Date, opts: Intl.DateTimeFormatOptions) => d.toLocaleDateString('th-TH', opts);

export function loadTasks(): Task[] {
  try {
    const raw = localStorage.getItem(STORE);
    if (raw) return JSON.parse(raw) as Task[];
  } catch { /* ignore */ }
  return seed();
}

export function saveTasks(tasks: Task[]) {
  try { localStorage.setItem(STORE, JSON.stringify(tasks)); } catch { /* ignore */ }
}

function seed(): Task[] {
  const t = new Date();
  const mk = (offset: number, title: string, start: number | null, end: number | null, priority = false): Task =>
    ({ id: uid(), title, date: ymd(addDays(t, offset)), start, end, priority, done: false, sample: true });
  return [
    mk(0, 'ส่งอีเมลสรุปงานให้หัวหน้า', 16 * 60, null),
    mk(1, 'ประชุมวางแผนงานประจำสัปดาห์', 9 * 60 + 30, 10 * 60 + 30, true),
    mk(2, 'ไปรษณีย์ส่งพัสดุ', null, null),
  ];
}

// ---------- ค้นหางานจากชื่อที่พูด ----------
function bigrams(s: string) {
  const out = new Set<string>();
  s = s.replace(/\s+/g, '');
  for (let i = 0; i < s.length - 1; i++) out.add(s.slice(i, i + 2));
  return out;
}

export function findTask(tasks: Task[], query: string, date: string | null): Task | null {
  const q = query.replace(/\s+/g, '');
  if (!q) return null;
  const qb = bigrams(q);
  const today = todayYmd();
  let best: { t: Task; score: number } | null = null;
  for (const t of tasks) {
    const name = t.title.replace(/\s+/g, '');
    let score = name === q ? 3 : name.includes(q) || q.includes(name) ? 2 : 0;
    if (!score) {
      const tb = bigrams(name);
      let hit = 0;
      qb.forEach((g) => { if (tb.has(g)) hit++; });
      score = qb.size ? (hit / qb.size) * 1.5 : 0;
      if (score < 0.75) continue;
    }
    if (date && t.date === date) score += 1;
    if (!t.done) score += 0.3;
    if (t.date >= today) score += 0.2;
    if (!best || score > best.score) best = { t, score };
  }
  return best?.t ?? null;
}

/** งานค้าง: ถ้ามีเดดไลน์ นับเมื่อเลยเดดไลน์ ถ้าไม่มี นับเมื่อเลยวันที่ลงตาราง */
export const isOverdue = (t: Pick<Task, 'done' | 'date' | 'due'>, today: string) =>
  !t.done && (t.due ? t.due < today : t.date < today);

/** เรียงงานในวันเดียวกัน: งานทั้งวันก่อน แล้วตามเวลาเริ่ม แล้วตามชื่อ */
export const byTime = (a: Task, b: Task) =>
  (a.start ?? -1) - (b.start ?? -1) || a.title.localeCompare(b.title, 'th');

export function timeRange(t: Pick<Task, 'start' | 'end'>) {
  return t.start != null ? fmtTime(t.start) + (t.end != null ? '–' + fmtTime(t.end) : '') : 'ทั้งวัน';
}

/** วัน/เวลาในรูปที่อ่านออกเสียงแล้วฟังเป็นธรรมชาติ เช่น "วันจันทร์ที่ 2 พฤศจิกายน เวลา 15 นาฬิกา 30 นาที" */
export function spokenWhen(t: Task) {
  const d = thaiDate(fromYmd(t.date), { weekday: 'long', day: 'numeric', month: 'long' });
  const tm = (m: number) => `${Math.floor(m / 60)} นาฬิกา${m % 60 ? ` ${m % 60} นาที` : ''}`;
  if (t.start == null) return `${d} ทั้งวัน`;
  return `${d} เวลา ${tm(t.start)}${t.end != null ? ` ถึง ${tm(t.end)}` : ''}`;
}

export function describe(t: Task) {
  const d = thaiDate(fromYmd(t.date), { weekday: 'short', day: 'numeric', month: 'short' });
  return t.start != null ? `${d} เวลา ${timeRange(t)} น.` : `${d} (ทั้งวัน)`;
}
