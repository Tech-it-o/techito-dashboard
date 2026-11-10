import { useState } from 'react';
import { addDays, fromYmd, ymd } from '../lib/parser';
import { byTime, isOverdue, thaiDate, todayYmd, type Task } from '../lib/tasks';
import type { Project } from '../lib/projects';
import { TaskRow } from './TaskRow';

interface Props {
  tasks: Task[];
  projects: Map<string, Project>;
  flashId: string | null;
  onOpenDay: (date: string) => void;
  onToggleDone: (task: Task, done: boolean) => void;
  onDelete: (task: Task) => void;
}

export function TaskListView({ tasks, projects, flashId, onOpenDay, onToggleDone, onDelete }: Props) {
  const [showDone, setShowDone] = useState(false);
  const today = todayYmd();
  const tomorrow = ymd(addDays(new Date(), 1));

  const open = tasks.filter((t) => !t.done);
  const done = tasks.filter((t) => t.done).sort((a, b) => b.date.localeCompare(a.date) || byTime(a, b));
  const overdue = open.filter((t) => isOverdue(t, today)).sort((a, b) => a.date.localeCompare(b.date) || byTime(a, b));

  const groups = new Map<string, Task[]>();
  open.filter((t) => !isOverdue(t, today)).sort((a, b) => a.date.localeCompare(b.date) || byTime(a, b)).forEach((t) => {
    const g = groups.get(t.date);
    if (g) g.push(t); else groups.set(t.date, [t]);
  });

  const dayName = (date: string) =>
    date === today ? 'วันนี้' : date === tomorrow ? 'พรุ่งนี้' : thaiDate(fromYmd(date), { weekday: 'long', day: 'numeric', month: 'long' });
  const short = (date: string) => thaiDate(fromYmd(date), { weekday: 'short', day: 'numeric', month: 'short' });
  const row = (t: Task, meta?: string) => (
    <TaskRow key={t.id} task={t} project={t.projectId ? projects.get(t.projectId) : undefined} meta={meta} flash={t.id === flashId} onToggleDone={onToggleDone} onDelete={onDelete} />
  );

  return (
    <section className="view tasks" aria-label="งานทั้งหมด">
      <div className="view-head">
        <h1>งานทั้งหมด</h1>
        <span className="count">ค้างอยู่ {open.length} งาน</span>
      </div>

      {open.length === 0 && <p className="empty">ไม่มีงานค้าง บอกผู้ช่วยเพื่อเพิ่มงานใหม่ได้เลย</p>}

      {overdue.length > 0 && (
        <div className="group overdue">
          <h2>เลยกำหนด</h2>
          <ul className="task-list">{overdue.map((t) => row(t, short(t.date)))}</ul>
        </div>
      )}

      {[...groups].map(([date, list]) => (
        <div className="group" key={date}>
          <h2><button type="button" className="linkish" onClick={() => onOpenDay(date)}>{dayName(date)}</button></h2>
          <ul className="task-list">{list.map((t) => row(t))}</ul>
        </div>
      ))}

      {done.length > 0 && (
        <div className="group">
          <button type="button" className="disclosure" aria-expanded={showDone} onClick={() => setShowDone(!showDone)}>
            {showDone ? 'ซ่อนงานที่เสร็จแล้ว' : `แสดงงานที่เสร็จแล้ว (${done.length})`}
          </button>
          {showDone && <ul className="task-list">{done.map((t) => row(t, short(t.date)))}</ul>}
        </div>
      )}
    </section>
  );
}
