import { timeRange, type Task } from '../lib/tasks';
import type { Project } from '../lib/projects';

interface Props {
  task: Task;
  flash?: boolean;
  /** ข้อความเล็กใต้ชื่องาน เช่น วันที่ (ใช้ในหน้างานทั้งหมด) */
  meta?: string;
  /** วิชา/โปรเจกต์ของงาน แสดงเป็นป้ายสี */
  project?: Project;
  onToggleDone: (task: Task, done: boolean) => void;
  onDelete: (task: Task) => void;
}

export function TaskRow({ task: t, flash, meta, project, onToggleDone, onDelete }: Props) {
  return (
    <li className={'task' + (t.done ? ' done' : '') + (t.priority ? ' hot' : '') + (flash ? ' flash' : '')}>
      <input
        type="checkbox"
        id={`chk-${t.id}`}
        checked={t.done}
        aria-label={`ทำ ${t.title} เสร็จแล้ว`}
        onChange={(e) => onToggleDone(t, e.target.checked)}
      />
      <span className="task-time">{timeRange(t)}</span>
      <label className="task-title" htmlFor={`chk-${t.id}`}>
        {t.title}
        {project && <span className={`chip proj-tag pc-${project.color}`}>{project.name}</span>}
        {t.priority && <span className="chip hot">ด่วน</span>}
        {t.sample && <span className="chip sample">ตัวอย่าง</span>}
        {meta && <small className="task-meta">{meta}</small>}
      </label>
      <button className="icon-btn del" type="button" aria-label={`ลบ ${t.title}`} onClick={() => onDelete(t)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
      </button>
    </li>
  );
}

