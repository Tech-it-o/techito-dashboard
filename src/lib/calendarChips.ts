import { byTime, taskCategory, type Task, type TaskCategory } from './tasks';
import { categoryName, type Project, type ProjectColor } from './projects';

/** ป้ายหนึ่งอันในช่องวันของปฏิทิน แทนงานหนึ่งชิ้นหรือหลายชิ้นที่อยู่วิชาและหมวดเดียวกัน */
export interface CalendarChip {
  key: string;
  /** เช่น "การบ้าน DataAlgo", "DataAlgo" หรือชื่องาน (งานที่ไม่ผูกวิชาและไม่มีหมวด) */
  label: string;
  tasks: Task[];
  /** หมวดของป้าย ใช้เลือกสีไฮไลต์งานติดดาว */
  category: TaskCategory | null;
  project?: Project;
  /** สีที่ผู้ใช้ตั้งให้งานเอง (งานที่ไม่มีหมวด) ใช้แทนสีวิชา */
  color?: ProjectColor;
  /** เวลาเริ่ม แสดงเฉพาะงานส่วนตัวที่ใช้ชื่องานเป็นป้าย */
  start: number | null;
  /** เวลาเริ่มที่เร็วที่สุดของงานในป้าย (null = ทั้งวัน) ใช้ในมุมมองสัปดาห์ */
  time: number | null;
  done: boolean;
  /** มีงานติดดาว (เสร็จแล้วหรือยังก็ได้) */
  hot: boolean;
}

/** รวมงานในวันเดียวเป็นป้ายสั้น ๆ: งานในวิชาแสดงแค่หมวดกับชื่อวิชา (เช่น "การบ้าน DataAlgo")
 *  งานวิชาและหมวดเดียวกันหลายชิ้นรวมเป็นป้ายเดียว ส่วนงานที่ไม่ผูกวิชาและไม่มีหมวดแสดงชื่องานเหมือนเดิม
 *  ลำดับป้ายตามงานชิ้นแรกของแต่ละกลุ่ม (list เรียงตามความสำคัญมาแล้ว) */
export function calendarChips(list: Task[], projects: Map<string, Project>, opts: { byTime?: boolean } = {}): CalendarChip[] {
  const chips = new Map<string, CalendarChip>();
  // มุมมองสัปดาห์: เรียงตามเวลา (งานทั้งวันขึ้นก่อน) แทนการให้งานติดดาวขึ้นก่อน
  for (const t of opts.byTime ? [...list].sort(byTime) : list) {
    const project = t.projectId ? projects.get(t.projectId) : undefined;
    const cat = taskCategory(t);
    const grouped = Boolean(project || cat);
    const label = [cat ? categoryName(cat, project) : null, project?.name].filter(Boolean).join(' ') || t.title;
    // งานในวิชาที่ตั้งสีต่างกันแยกเป็นคนละป้าย สีจะได้ไม่ปนกัน
    const color = cat ? undefined : t.color;
    const key = grouped ? `${cat ?? ''}|${project?.id ?? ''}|${color ?? ''}` : `task|${t.id}`;
    const chip = chips.get(key);
    if (chip) {
      chip.tasks.push(t);
      chip.done = chip.done && Boolean(t.done);
      chip.hot = chip.hot || Boolean(t.priority);
      if (t.start != null && (chip.time == null || t.start < chip.time)) chip.time = t.start;
    } else {
      chips.set(key, { key, label, tasks: [t], category: cat, project, color, start: grouped ? null : t.start ?? null, time: t.start ?? null, done: Boolean(t.done), hot: Boolean(t.priority) });
    }
  }
  // ป้ายที่มีงานติดดาวที่ยังไม่เสร็จขึ้นก่อน จะได้ไม่ถูกซ่อนใน "อีก N งาน"
  // งานติดดาวที่เสร็จแล้วยังไฮไลต์อยู่ แต่ไม่ถูกดันขึ้นแย่งที่
  if (opts.byTime) return [...chips.values()];
  const urgent = (c: CalendarChip) => Number(c.hot && !c.done);
  return [...chips.values()].sort((a, b) => urgent(b) - urgent(a));
}
