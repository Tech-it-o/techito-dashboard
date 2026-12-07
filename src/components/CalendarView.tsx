import { useLayoutEffect, useRef } from 'react';
import type { NewTask } from './QuickAdd';
import { addDays, fmtTime, fromYmd, ymd } from '../lib/parser';
import { motionReduced } from '../lib/motion';
import { byImportance, taskCategory, thaiDate, todayYmd, type Task } from '../lib/tasks';
import { taskColorClass, type Project } from '../lib/projects';
import { calendarChips } from '../lib/calendarChips';
import { TaskRow } from './TaskRow';
import { Avatar } from './Avatar';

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
  onTogglePriority: (task: Task) => void;
  onEditTask: (task: Task, value: NewTask) => void;
}

const mondayOf = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));

const STAR = 'm12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z';

export function CalendarView({ tasks, projects, selected, mode, flashId, onMode, onSelect, onToggleDone, onDelete, onTogglePriority, onEditTask }: Props) {
  const today = todayYmd();
  const sel = fromYmd(selected);

  const byDate = new Map<string, Task[]>();
  for (const t of tasks) {
    const list = byDate.get(t.date);
    if (list) list.push(t); else byDate.set(t.date, [t]);
  }
  byDate.forEach((list) => list.sort(byImportance));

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

  // เปลี่ยนเดือน/สัปดาห์: ช่องวันไหลเข้าจากทิศที่ไป (ถัดไป = จากขวา ก่อนหน้า = จากซ้าย)
  // เทียบวันแรกของตารางกับครั้งก่อน จึงใช้ได้ทั้งปุ่มลูกศร ปุ่มวันนี้ และการกดวันนอกเดือน
  const gridRef = useRef<HTMLDivElement>(null);
  const startKey = ymd(days[0]);
  const prevView = useRef({ startKey, mode });
  useLayoutEffect(() => {
    const prev = prevView.current;
    prevView.current = { startKey, mode };
    if (prev.mode !== mode || prev.startKey === startKey || motionReduced()) return;
    const dir = startKey > prev.startKey ? 1 : -1;
    gridRef.current?.querySelectorAll('.cell').forEach((cell, i) => {
      cell.animate(
        [{ opacity: 0, transform: `translateX(${dir * 36}px)` }, { opacity: 1, transform: 'none' }],
        { duration: 320, delay: (i % 7) * 14, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' },
      );
    });
    gridRef.current?.previousElementSibling?.querySelector('h1')?.animate(
      [{ opacity: 0, transform: `translateX(${dir * 18}px)` }, { opacity: 1, transform: 'none' }],
      { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }, [startKey, mode]);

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

      <div ref={gridRef} className={`grid-cal ${mode}`}>
        {DOW.map((d, i) => <div key={d} className={'dow' + (i >= 5 ? ' weekend' : '')} aria-hidden="true">{d}</div>)}
        {days.map((d) => {
          const key = ymd(d);
          const list = byDate.get(key) ?? [];
          const open = list.filter((t) => !t.done).length;
          // งานติดดาวที่ติ๊กเสร็จแล้วยังนับและไฮไลต์อยู่
          const starredList = list.filter((t) => t.priority);
          const starred = starredList.length;
          // ดาวข้างเลขวันใช้สีของงานติดดาวชิ้นแรกที่ยังไม่เสร็จ (ถ้าเสร็จหมดใช้ชิ้นแรก): สีหมวด > สีวิชา > เหลือง
          const first = starredList.find((t) => !t.done) ?? starredList[0];
          const starProject = first?.projectId ? projects.get(first.projectId) : undefined;
          const starCat = first ? taskCategory(first) : null;
          const starClass = first ? taskColorClass(starCat, first.color, starProject) : '';
          const outside = mode === 'month' && d.getMonth() !== sel.getMonth();
          // ช่องวันแสดงแค่หมวดกับวิชา (เช่น "การบ้าน DataAlgo") ชื่องานเต็มดูได้ในรายการด้านล่างเมื่อกดวัน
          const chips = calendarChips(list, projects, { byTime: mode === 'week' });
          const shown = mode === 'month' ? chips.slice(0, MAX_CHIPS) : chips;
          const hidden = chips.slice(shown.length).reduce((n, c) => n + c.tasks.length, 0);
          return (
            <button
              key={key}
              type="button"
              className={'cell' + (key === selected ? ' selected' : '') + (key === today ? ' is-today' : '') + (outside ? ' outside' : '')}
              aria-label={`${thaiDate(d, { weekday: 'long', day: 'numeric', month: 'long' })}${open ? ` มี ${open} งาน` : ' ไม่มีงาน'}${starred ? ` สำคัญ ${starred} งาน` : ''}`}
              aria-pressed={key === selected}
              onClick={() => onSelect(key)}
            >
              <span className="num-row">
                <span className="num">{d.getDate()}</span>
                {starred > 0 && <svg className={'day-star' + starClass} viewBox="0 0 24 24" aria-hidden="true"><path d={STAR} /></svg>}
              </span>
              <span className="chips">
                {shown.map((c) => (
                  <span
                    key={c.key}
                    className={'ev' + (c.done ? ' done' : '') + (c.hot ? ' hot' : '') + taskColorClass(c.category, c.color, c.project)}
                    title={c.tasks.map((t) => t.title).join('\n')}
                  >
                    {c.hot && <svg className="ev-star" viewBox="0 0 24 24" aria-hidden="true"><path d={STAR} /></svg>}
                    {mode === 'week' ? c.time != null && <b>{fmtTime(c.time)}</b> : c.start != null && <b>{fmtTime(c.start)}</b>}
                    <span className="ev-label">{c.label}</span>
                    {c.tasks.length > 1 && <span className="ev-count">×{c.tasks.length}</span>}
                  </span>
                ))}
                {hidden > 0 && <span className="more">อีก {hidden} งาน</span>}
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
          <div className="empty sleepy"><Avatar mood="sleep" /><p>ยังไม่มีงานวันนี้ บอกผู้ช่วยได้เลย เช่น “ลงตารางประชุมทีม 10 โมง”</p></div>
        ) : (
          <ul className="task-list">
            {dayTasks.map((t) => (
              <TaskRow key={t.id} task={t} project={t.projectId ? projects.get(t.projectId) : undefined} flash={t.id === flashId} onToggleDone={onToggleDone} onDelete={onDelete} onTogglePriority={onTogglePriority} onEditTask={onEditTask} />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
