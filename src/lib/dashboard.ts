import { byImportance, isOverdue, taskCategory, todayYmd, type Task, type TaskCategory } from './tasks';
import { daysUntil, dueLabel, projectStats, type Project, type ProjectColor } from './projects';

/** ค่าที่แสดงบนแดชบอร์ด คำนวณจาก task และ project เดิมเท่านั้น ไม่มีการแก้ข้อมูล */

export interface TodaySummary {
  tasks: Task[];
  total: number;
  done: number;
  open: number;
  pct: number;
  /** งานที่ยังไม่เสร็จจากวันก่อน */
  overdue: number;
}

export function todaySummary(tasks: Task[]): TodaySummary {
  const today = todayYmd();
  const list = tasks.filter((t) => t.date === today).sort(byImportance);
  const done = list.filter((t) => t.done).length;
  return {
    tasks: list,
    total: list.length,
    done,
    open: list.length - done,
    pct: list.length ? Math.round((done / list.length) * 100) : 0,
    overdue: tasks.filter((t) => isOverdue(t, today)).length,
  };
}

export function greetingFor(hour: number) {
  if (hour >= 5 && hour < 12) return 'สวัสดีตอนเช้าเมี้ยว';
  if (hour >= 12 && hour < 17) return 'สวัสดีตอนบ่ายเมี้ยว';
  if (hour >= 17 && hour < 21) return 'สวัสดีตอนเย็นเมี้ยว';
  return 'ดึกแล้วนะเมี้ยว';
}

export function summaryLine(s: TodaySummary) {
  const today = s.open > 0 ? `วันนี้เหลือ ${s.open} งาน` : 'วันนี้ไม่มี task แล้ว!';
  return s.overdue > 0 ? `${today} ค้างจากวันก่อน ${s.overdue} งาน` : today;
}

/** ตัวเลข 4 หลักของเวลาแบบ 24 ชั่วโมง เช่น 09:05 ได้ ['0','9','0','5'] */
export function clockDigits(d: Date) {
  return [d.getHours(), d.getMinutes()].flatMap((n) => String(n).padStart(2, '0').split(''));
}

export function msToNextMinute(d: Date) {
  return 60_000 - (d.getSeconds() * 1000 + d.getMilliseconds());
}

export interface Alert {
  id: string;
  kind: 'overdue' | 'deadline' | 'soon' | 'project';
  title: string;
  label: string;
  date: string;
  /** งานติดดาว: การ์ดไฮไลต์ด้วยสีเดียวกับปฏิทิน */
  priority?: boolean;
  projectId?: string;
  category?: TaskCategory | null;
  color?: ProjectColor;
}

const KIND_ORDER: Record<Alert['kind'], number> = { overdue: 0, deadline: 1, soon: 2, project: 3 };
/** งานด่วนที่กำหนดภายในกี่วันจึงจะขึ้นเตือน */
const URGENT_DAYS = 3;
/** งานที่มีเดดไลน์ภายในกี่วันจึงจะขึ้นเตือน */
const DEADLINE_DAYS = 3;
/** ตรงกับเกณฑ์ "ใกล้ถึงกำหนด" ในหน้าวิชาและโปรเจกต์ */
const PROJECT_DAYS = 7;

export function collectAlerts(tasks: Task[], projects: Project[]): Alert[] {
  const today = todayYmd();
  const out: Alert[] = [];
  for (const t of tasks) {
    if (t.done) continue;
    const mark = { priority: Boolean(t.priority), projectId: t.projectId, category: taskCategory(t), color: t.color };
    if (t.due) {
      // งานที่มีเดดไลน์: เตือนตามเดดไลน์อย่างเดียว ไม่ดูวันที่ลงตาราง
      if (daysUntil(t.due) <= DEADLINE_DAYS) {
        out.push({ id: t.id, kind: t.due < today ? 'overdue' : 'deadline', title: t.title, label: `เดดไลน์ ${dueLabel(t.due)}`, date: t.due, ...mark });
      }
      continue;
    }
    if (t.date < today) out.push({ id: t.id, kind: 'overdue', title: t.title, label: dueLabel(t.date), date: t.date, ...mark });
    else if (t.priority && daysUntil(t.date) <= URGENT_DAYS) out.push({ id: t.id, kind: 'soon', title: t.title, label: dueLabel(t.date), date: t.date, ...mark });
  }
  for (const p of projects) {
    if (!p.due) continue;
    const n = daysUntil(p.due);
    const stats = projectStats(p, tasks);
    if (n <= PROJECT_DAYS && (n >= 0 || stats.done < stats.total)) {
      out.push({ id: p.id, kind: 'project', title: p.name, label: dueLabel(p.due), date: p.due });
    }
  }
  // ที่เลยกำหนดแล้ว (งานหรือโปรเจกต์) ขึ้นก่อน เรียงจากที่เลยมานานสุด วันเดียวกันให้งานติดดาวขึ้นก่อน
  // ที่เหลือเรียงตามประเภทแล้วตามวัน
  const late = (a: Alert) => (a.date < today ? 0 : 1);
  return out.sort((a, b) =>
    late(a) - late(b)
    || (late(a) === 0 ? 0 : KIND_ORDER[a.kind] - KIND_ORDER[b.kind])
    || a.date.localeCompare(b.date)
    || Number(Boolean(b.priority)) - Number(Boolean(a.priority)));
}

/** รูปแบบข้อมูลของการ์ดการแข่งขัน: ยังไม่มีแหล่งข้อมูลในแอป */
export interface Competition {
  id: string;
  name: string;
  deadline: string;
  url: string;
}
