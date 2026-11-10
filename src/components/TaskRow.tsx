import { useState } from 'react';
import { fromYmd } from '../lib/parser';
import { thaiDate, timeRange, todayYmd, type Task } from '../lib/tasks';
import { daysUntil, dueLabel, type Project } from '../lib/projects';

interface Props {
  task: Task;
  flash?: boolean;
  /** ข้อความเล็กใต้ชื่องาน เช่น วันที่ (ใช้ในหน้างานทั้งหมด) */
  meta?: string;
  /** วิชา/โปรเจกต์ของงาน แสดงเป็นป้ายสี */
  project?: Project;
  onToggleDone: (task: Task, done: boolean) => void;
  onDelete: (task: Task) => void;
  /** ถ้าส่งมา จะแสดงช่องตั้ง/แก้เดดไลน์ (ใช้ในหน้าวิชาและโปรเจกต์) */
  onSetDue?: (task: Task, due: string | null) => void;
}

/** ระดับความเร่งของเดดไลน์ ใช้เลือกสีป้าย */
function dueTone(t: Task) {
  if (!t.due) return '';
  if (t.done) return ' muted';
  if (t.due < todayYmd()) return ' late';
  return daysUntil(t.due) <= 2 ? ' soon' : '';
}

function DueEditor({ task: t, onSetDue }: { task: Task; onSetDue: NonNullable<Props['onSetDue']> }) {
  const [editing, setEditing] = useState(false);
  if (!t.due && !editing) {
    return (
      <button type="button" className="due-add" onClick={() => setEditing(true)} aria-label={`ตั้งเดดไลน์ของ ${t.title}`}>
        + เดดไลน์
      </button>
    );
  }
  return (
    <span className="due-edit">
      <input
        type="date"
        value={t.due ?? ''}
        aria-label={`เดดไลน์ของ ${t.title}`}
        autoFocus={editing && !t.due}
        onChange={(e) => onSetDue(t, e.target.value || null)}
        onBlur={() => setEditing(false)}
      />
      {t.due && (
        <button type="button" className="icon-btn due-clear" aria-label={`ลบเดดไลน์ของ ${t.title}`} onClick={() => { setEditing(false); onSetDue(t, null); }}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17" /></svg>
        </button>
      )}
    </span>
  );
}

export function TaskRow({ task: t, flash, meta, project, onToggleDone, onDelete, onSetDue }: Props) {
  return (
    <li className={'task' + (t.done ? ' done' : '') + (t.priority ? ' hot' : '') + (flash ? ' flash' : '') + (onSetDue ? ' has-due-edit' : '')}>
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
        {t.due && (
          <span className={'chip due' + dueTone(t)} title={dueLabel(t.due)}>
            ส่ง {thaiDate(fromYmd(t.due), { day: 'numeric', month: 'short' })}
          </span>
        )}
        {t.sample && <span className="chip sample">ตัวอย่าง</span>}
        {meta && <small className="task-meta">{meta}</small>}
      </label>
      {onSetDue && <DueEditor task={t} onSetDue={onSetDue} />}
      <button className="icon-btn del" type="button" aria-label={`ลบ ${t.title}`} onClick={() => onDelete(t)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
      </button>
    </li>
  );
}
