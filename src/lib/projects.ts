import { fromYmd } from './parser';
import { byTime, isOverdue, todayYmd, type Task } from './tasks';

/** วิชาเรียน หรือ โปรเจกต์ที่กำลังทำ — งานแต่ละชิ้นผูกกับรายการเหล่านี้ผ่าน task.projectId */
export type ProjectKind = 'subject' | 'project';

export const PROJECT_COLORS = ['violet', 'rose', 'teal', 'amber', 'blue', 'green'] as const;
export type ProjectColor = (typeof PROJECT_COLORS)[number];

export const COLOR_NAME: Record<ProjectColor, string> = {
  violet: 'ม่วง', rose: 'ชมพู', teal: 'เขียวน้ำทะเล', amber: 'เหลืองอำพัน', blue: 'น้ำเงิน', green: 'เขียว',
};

export interface Project {
  id: string;
  name: string;
  kind: ProjectKind;
  color: ProjectColor;
  /** กำหนดส่ง/วันสอบ YYYY-MM-DD ถ้ามี */
  due: string | null;
  note?: string;
}

const STORE = 'voice-planner.projects.v1';

export function loadProjects(): Project[] {
  try {
    const raw = localStorage.getItem(STORE);
    if (raw) return JSON.parse(raw) as Project[];
  } catch { /* ignore */ }
  return [];
}

export function saveProjects(projects: Project[]) {
  try { localStorage.setItem(STORE, JSON.stringify(projects)); } catch { /* ignore */ }
}

/** เลือกสีที่ยังใช้น้อยที่สุด ให้รายการใหม่ไม่ซ้ำสีกับของเดิม */
export function nextColor(projects: Project[]): ProjectColor {
  const used = new Map<ProjectColor, number>(PROJECT_COLORS.map((c) => [c, 0]));
  projects.forEach((p) => used.set(p.color, (used.get(p.color) ?? 0) + 1));
  return [...used].sort((a, b) => a[1] - b[1])[0][0];
}

export interface ProjectStats {
  tasks: Task[];
  total: number;
  done: number;
  overdue: number;
  /** งานที่ยังไม่เสร็จชิ้นถัดไป (นับจากวันนี้) */
  next: Task | null;
}

export function projectStats(p: Project, tasks: Task[]): ProjectStats {
  const today = todayYmd();
  const list = tasks.filter((t) => t.projectId === p.id)
    .sort((a, b) => Number(a.done) - Number(b.done) || a.date.localeCompare(b.date) || byTime(a, b));
  const open = list.filter((t) => !t.done);
  return {
    tasks: list,
    total: list.length,
    done: list.length - open.length,
    overdue: open.filter((t) => isOverdue(t, today)).length,
    next: open.find((t) => t.date >= today) ?? null,
  };
}

/** จำนวนวันจากวันนี้ถึงวันที่ระบุ (ติดลบ = ผ่านมาแล้ว) */
export function daysUntil(date: string) {
  const ms = fromYmd(date).getTime() - fromYmd(todayYmd()).getTime();
  return Math.round(ms / 86_400_000);
}

export function dueLabel(date: string) {
  const n = daysUntil(date);
  if (n === 0) return 'ครบกำหนดวันนี้';
  if (n === 1) return 'ครบกำหนดพรุ่งนี้';
  if (n < 0) return `เลยกำหนดมา ${-n} วัน`;
  return `อีก ${n} วัน`;
}
