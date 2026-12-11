import { useContext, useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type CSSProperties, type MouseEvent } from 'react';
import { celebrate, expectReorder, reorderExpected } from '../lib/celebrate';
import { motionReduced } from '../lib/motion';
import { isMuted, playSfx } from '../lib/sounds';
import { fromYmd } from '../lib/parser';
import { taskCategory, thaiDate, timeRange, todayYmd, type Task } from '../lib/tasks';
import { daysUntil, dueLabel, taskColorClass, type Project } from '../lib/projects';
import { ProjectsContext } from '../lib/projectsContext';
import { QuickAdd, type NewTask } from './QuickAdd';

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
  /** ถ้าส่งมา จะแสดงปุ่มดาวสำหรับทำเครื่องหมายงานสำคัญ */
  onTogglePriority?: (task: Task) => void;
  /** ถ้าส่งมา จะแสดงปุ่มดินสอ เปิดฟอร์มแก้งานแบบเดียวกับตอนเพิ่ม */
  onEditTask?: (task: Task, value: NewTask) => void;
  /** ข้อความที่แสดงแทนชื่องาน เช่น ตัดคำนำหน้าหมวดออกเมื่ออยู่ใต้หัวข้อหมวดแล้ว */
  titleText?: string;
  /** ลำดับในรายการ ใช้หน่วงเวลาให้แถวไหลลงมาทีละแถวตอนกางหมวด */
  order?: number;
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

const POP_MS = 700;
const SLIDE_MS = 420;

export function TaskRow({ task: t, flash, meta, project, onToggleDone, onDelete, onSetDue, onTogglePriority, onEditTask, titleText, order }: Props) {
  const [editing, setEditing] = useState(false);
  const allProjects = useContext(ProjectsContext);
  const editBtnRef = useRef<HTMLButtonElement>(null);
  const rowRef = useRef<HTMLLIElement>(null);
  const prevTop = useRef<number | null>(null);
  const [pop, setPop] = useState<'done' | 'star' | null>(null);

  useEffect(() => {
    if (!pop) return;
    const id = window.setTimeout(() => setPop(null), POP_MS);
    return () => window.clearTimeout(id);
  }, [pop]);

  // FLIP: ถ้าแถวย้ายตำแหน่งหลังกดดาวหรือติ๊กเสร็จ ให้ไหลจากที่เดิมไปที่ใหม่ แทนการกระโดด
  useLayoutEffect(() => {
    const el = rowRef.current;
    if (!el) return;
    const top = el.offsetTop;
    const from = prevTop.current;
    prevTop.current = top;
    if (from == null || from === top || !reorderExpected() || motionReduced()) return;
    el.animate([{ transform: `translateY(${from - top}px)` }, { transform: 'none' }], { duration: SLIDE_MS, easing: 'cubic-bezier(.2,.8,.2,1)' });
  });

  const toggleDone = (e: ChangeEvent<HTMLInputElement>) => {
    const done = e.target.checked;
    expectReorder();
    if (done) {
      setPop('done');
      celebrate('paws', e.target);
    } else if (!isMuted()) playSfx('click');
    onToggleDone(t, done);
  };

  const togglePriority = (e: MouseEvent<HTMLButtonElement>) => {
    if (!onTogglePriority) return;
    expectReorder();
    if (!t.priority) {
      setPop('star');
      celebrate('sparkle', e.currentTarget);
    } else if (!isMuted()) playSfx('click');
    onTogglePriority(t);
  };

  const closeEdit = () => {
    setEditing(false);
    requestAnimationFrame(() => editBtnRef.current?.focus());
  };
  const saveEdit = (v: NewTask) => {
    onEditTask?.(t, v);
    closeEdit();
  };

  // สีไฮไลต์งานติดดาวเหมือนบนปฏิทิน: สีหมวด > สีวิชา > สีเหลือง
  const hl = t.priority ? taskColorClass(taskCategory(t), t.color, project) : '';

  if (editing) {
    return (
      <li className="task task-editing">
        <QuickAdd initial={t} projects={allProjects} onAdd={saveEdit} onCancel={closeEdit} />
      </li>
    );
  }

  return (
    <li ref={rowRef} style={order != null ? ({ '--i': Math.min(order, 8) } as CSSProperties) : undefined} className={'task' + (t.done ? ' done' : '') + (t.priority ? ' hot' + hl : '') + (flash ? ' flash' : '') + (onSetDue ? ' has-due-edit' : '') + (pop ? ` pop-${pop}` : '')}>
      <input
        type="checkbox"
        id={`chk-${t.id}`}
        checked={t.done}
        aria-label={`ทำ ${t.title} เสร็จแล้ว`}
        data-own-fx=""
        onChange={toggleDone}
      />
      <span className="task-time">{timeRange(t)}</span>
      <label className="task-title" htmlFor={`chk-${t.id}`} data-own-fx="">
        <span className="task-name">{titleText ?? t.title}</span>
        {project && <span className={`chip proj-tag pc-${project.color}`}>{project.name}</span>}
        {t.priority && <span className="chip hot">สำคัญ</span>}
        {t.due && (
          <span className={'chip due' + dueTone(t)} title={dueLabel(t.due)}>
            ส่ง {thaiDate(fromYmd(t.due), { day: 'numeric', month: 'short' })}
          </span>
        )}
        {t.sample && <span className="chip sample">ตัวอย่าง</span>}
        {meta && <small className="task-meta">{meta}</small>}
      </label>
      {onSetDue && <DueEditor task={t} onSetDue={onSetDue} />}
      <span className="task-actions">
        {onEditTask && (
          <button ref={editBtnRef} className="icon-btn edit-btn" type="button" aria-label={`แก้งาน ${t.title}`} title="แก้งาน" onClick={() => setEditing(true)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" /></svg>
          </button>
        )}
        {onTogglePriority && (
          <button
            className="icon-btn star-btn"
            type="button"
            aria-pressed={t.priority}
            aria-label={`สำคัญ: ${t.title}`}
            title={t.priority ? 'เลิกทำเครื่องหมายสำคัญ' : 'ทำเครื่องหมายสำคัญ'}
            data-own-fx=""
            onClick={togglePriority}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" /></svg>
          </button>
        )}
        <button className="icon-btn del" type="button" aria-label={`ลบ ${t.title}`} onClick={() => onDelete(t)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </span>
    </li>
  );
}
