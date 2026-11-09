import { addDays, fmtTime, fromYmd, ymd } from '../lib/parser';
import { byTime, thaiDate, todayYmd, type Task } from '../lib/tasks';
import type { Project } from '../lib/projects';
import { TaskRow } from './TaskRow';

export type CalMode = 'month' | 'week';

const DOW = ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'];
const MAX_CHIPS = 3;

interface Props {
  tasks: Task[];
  projects: Map<string, Project>;
  selected: string;
  mode: CalMode;
  flashId: string | null;
  onMode: (mode: CalMode) => void;
  onSelect: (date: string) => void;
  onToggleDone: (task: Task, done: boolean) => void;
  onDelete: (task: Task) => void;
}

const mondayOf = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));

export function CalendarView({ tasks, projects, selected, mode, flashId, onMode, onSelect, onToggleDone, onDelete }: Props) {
  const today = todayYmd();
  const sel = fromYmd(selected);

  const byDate = new Map<string, Task[]>();
  for (const t of tasks) {
    const list = byDate.get(t.date);
    if (list) list.push(t); else byDate.set(t.date, [t]);
  }
  byDate.forEach((list) => list.sort(byTime));

  let days: Date[];
  let title: string;
  if (mode === 'month') {
    const first = new Date(sel.getFullYear(), sel.getMonth(), 1);
    const start = mondayOf(first);
    const last = new Date(sel.getFullYear(), sel.getMonth() + 1, 0);
    const weeks = Math.ceil(((first.getDay() + 6) % 7 + last.getDate()) / 7);
    days = Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i));
    title = thaiDate(sel, { month: 'long', year: 'numeric' });
  } else {
    const mon = mondayOf(sel);
    days = Array.from({ length: 7 }, (_, i) => addDays(mon, i));
    const sun = days[6];
    title = mon.getMonth() === sun.getMonth()
      ? `${mon.getDate()}–${thaiDate(sun, { day: 'numeric', month: 'long', year: 'numeric' })}`
      : `${thaiDate(mon, { day: 'numeric', month: 'short' })} – ${thaiDate(sun, { day: 'numeric', month: 'short', year: 'numeric' })}`;
  }

  const shift = (n: number) => {
    if (mode === 'week') return onSelect(ymd(addDays(sel, n * 7)));
    // เลื่อนเดือน: คงวันที่เดิมไว้ ถ้าเดือนใหม่สั้นกว่าให้ใช้วันสุดท้าย
    const target = new Date(sel.getFullYear(), sel.getMonth() + n, 1);
    const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    onSelect(ymd(new Date(target.getFullYear(), target.getMonth(), Math.min(sel.getDate(), lastDay))));
  };

  const dayTasks = byDate.get(selected) ?? [];

  return (
    <section className="view calendar" aria-label="ปฏิทิน">
      <div className="view-head">
        <h1>{title}</h1>
        <div className="seg" role="group" aria-label="มุมมองปฏิทิน">
          <button type="button" aria-pressed={mode === 'month'} onClick={() => onMode('month')}>เดือน</button>
          <button type="button" aria-pressed={mode === 'week'} onClick={() => onMode('week')}>สัปดาห์</button>
        </div>
        <div className="pager">
          <button type="button" className="icon-btn" aria-label={mode === 'month' ? 'เดือนก่อน' : 'สัปดาห์ก่อน'} onClick={() => shift(-1)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6" /></svg>
          </button>
          <button type="button" className="today-btn" onClick={() => onSelect(today)}>วันนี้</button>
          <button type="button" className="icon-btn" aria-label={mode === 'month' ? 'เดือนถัดไป' : 'สัปดาห์ถัดไป'} onClick={() => shift(1)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
          </button>
        </div>
      </div>

      <div className={`grid-cal ${mode}`}>
        {DOW.map((d, i) => <div key={d} className={'dow' + (i >= 5 ? ' weekend' : '')} aria-hidden="true">{d}</div>)}
        {days.map((d) => {
          const key = ymd(d);
          const list = byDate.get(key) ?? [];
          const open = list.filter((t) => !t.done).length;
          const outside = mode === 'month' && d.getMonth() !== sel.getMonth();
          const shown = mode === 'month' ? list.slice(0, MAX_CHIPS) : list;
          return (
            <button
              key={key}
              type="button"
              className={'cell' + (key === selected ? ' selected' : '') + (key === today ? ' is-today' : '') + (outside ? ' outside' : '')}
              aria-label={`${thaiDate(d, { weekday: 'long', day: 'numeric', month: 'long' })}${open ? ` มี ${open} งาน` : ' ไม่มีงาน'}`}
              aria-pressed={key === selected}
              onClick={() => onSelect(key)}
            >
              <span className="num">{d.getDate()}</span>
              <span className="chips">
                {shown.map((t) => (
                  <span key={t.id} className={'ev' + (t.done ? ' done' : '') + (t.priority ? ' hot' : '') + (t.projectId && projects.has(t.projectId) ? ` pc-${projects.get(t.projectId)!.color} has-proj` : '')}>
                    {t.start != null && <b>{fmtTime(t.start)}</b>}
                    {t.title}
                  </span>
                ))}
                {list.length > shown.length && <span className="more">อีก {list.length - shown.length} งาน</span>}
              </span>
            </button>
          );
        })}
      </div>

      <div className="agenda">
        <h2>
          {thaiDate(sel, { weekday: 'long', day: 'numeric', month: 'long' })}
          {selected === today && <span className="today-tag">วันนี้</span>}
        </h2>
        {dayTasks.length === 0 ? (
          <p className="empty">ยังไม่มีงานวันนี้ บอกผู้ช่วยได้เลย เช่น “ลงตารางประชุมทีม 10 โมง”</p>
        ) : (
          <ul className="task-list">
            {dayTasks.map((t) => (
              <TaskRow key={t.id} task={t} project={t.projectId ? projects.get(t.projectId) : undefined} flash={t.id === flashId} onToggleDone={onToggleDone} onDelete={onDelete} />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
