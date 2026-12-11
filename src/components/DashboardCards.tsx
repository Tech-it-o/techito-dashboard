import { useEffect, useRef, useState } from 'react';
import type { NewTask } from './QuickAdd';
import { fromYmd } from '../lib/parser';
import { groupByCategory, thaiDate, titleWithoutCategory, todayYmd, type Task, type TaskCategory } from '../lib/tasks';
import { getCelebratedDay, getOpenCategories, setCelebratedDay, setOpenCategories } from '../lib/preferences';
import { celebrate } from '../lib/celebrate';
import { useCountUp } from '../hooks/useCountUp';
import { categoryClassIn, categoryName, dueLabel, projectStats, taskColorClass, type Project } from '../lib/projects';
import type { Alert, Competition, TodaySummary } from '../lib/dashboard';
import type { View } from './TopNav';
import { Card, MukiNote, type CardStatus } from './Card';
import { TaskRow } from './TaskRow';
import { CardCat } from './CatDecor';

interface TodayProps {
  summary: TodaySummary;
  projects: Map<string, Project>;
  flashId: string | null;
  onOpenDay: (date: string) => void;
  onToggleDone: (task: Task, done: boolean) => void;
  onDelete: (task: Task) => void;
  onTogglePriority: (task: Task) => void;
  onEditTask: (task: Task, value: NewTask) => void;
}

interface FoldProps extends Omit<TodayProps, 'summary' | 'onOpenDay'> {
  category: TaskCategory | null;
  items: Task[];
  open: boolean;
  onToggleOpen: () => void;
}

/** หมวดหนึ่งในการ์ด Task วันนี้: หัวข้อบอกจำนวนที่เสร็จและงานติดดาว กดเพื่อเลื่อนเปิด/ปิด */
function CategoryFold({ category, items, open, onToggleOpen, projects, flashId, onToggleDone, onDelete, onTogglePriority, onEditTask }: FoldProps) {
  const key = category ?? 'other';
  const panelId = `today-cat-${encodeURIComponent(key)}`;
  const done = items.filter((t) => t.done).length;
  const starred = items.filter((t) => t.priority && !t.done).length;
  // การ์ดนี้รวมหลายวิชา: ใช้ชื่อ/สีที่ปรับไว้เมื่องานในหมวดมาจากวิชาเดียวกันทั้งหมด
  const pids = new Set(items.map((t) => t.projectId));
  const owner = pids.size === 1 ? projects.get([...pids][0] ?? '') : undefined;
  return (
    <section className={`cat-fold ${categoryClassIn(category, owner)}` + (open ? ' open' : '')}>
      <h3>
        <button type="button" className="cat-toggle" aria-expanded={open} aria-controls={panelId} onClick={onToggleOpen}>
          <span className="cat-dot" aria-hidden="true" />
          <span className="cat-name">{category ? categoryName(category, owner) : 'อื่น ๆ'}</span>
          {starred > 0 && <span className="cat-star" aria-label={`สำคัญ ${starred} งาน`}>★ {starred}</span>}
          <span className="cat-count" aria-label={`เสร็จ ${done} จาก ${items.length} งาน`}>{done}/{items.length}</span>
          <svg className="cat-caret" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </button>
      </h3>
      <div className="cat-panel" id={panelId} inert={!open}>
        <div className="cat-panel-inner">
          <ul className="task-list">
            {items.map((t, i) => (
              <TaskRow key={t.id} task={t} titleText={category ? titleWithoutCategory(t.title) : undefined}
                project={t.projectId ? projects.get(t.projectId) : undefined} flash={t.id === flashId}
                onToggleDone={onToggleDone} onDelete={onDelete} onTogglePriority={onTogglePriority} onEditTask={onEditTask} order={i} />
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

export function TodayTasksCard({ summary, projects, flashId, onOpenDay, onToggleDone, onDelete, onTogglePriority, onEditTask }: TodayProps) {
  const label = thaiDate(new Date(), { weekday: 'short', day: 'numeric', month: 'short' });
  const [openKeys, setOpenKeys] = useState(() => new Set(getOpenCategories()));
  const groups = groupByCategory(summary.tasks);
  const toggle = (key: string) => {
    const next = new Set(openKeys);
    if (next.has(key)) next.delete(key); else next.add(key);
    setOpenKeys(next);
    setOpenCategories([...next]);
  };
  const rowProps = { projects, flashId, onToggleDone, onDelete, onTogglePriority, onEditTask };
  return (
    <Card
      title="Task วันนี้" count={label} layer="back" tuck="right" area="tasks"
      action={<button type="button" className="card-link" onClick={() => onOpenDay(todayYmd())}>เปิดปฏิทิน</button>}
    >
      {summary.total === 0 ? (
        <MukiNote mood="sleep">วันนี้ว่าง Muki ของีบก่อนนะ บอก Muki เพื่อเพิ่มงานได้เลย</MukiNote>
      ) : groups[0][0] === undefined ? (
        <ul className="task-list scroll-y">
          {summary.tasks.map((t) => (
            <TaskRow key={t.id} task={t} project={t.projectId ? projects.get(t.projectId) : undefined} flash={t.id === flashId} onToggleDone={onToggleDone} onDelete={onDelete} onTogglePriority={onTogglePriority} onEditTask={onEditTask} />
          ))}
        </ul>
      ) : (
        <div className="cat-folds scroll-y">
          {groups.map(([category, items]) => {
            const key = category ?? 'other';
            // งานที่เพิ่งเพิ่มหรือแก้อยู่ในหมวดที่พับไว้: เปิดให้เห็น
            const open = openKeys.has(key) || items.some((t) => t.id === flashId);
            return <CategoryFold key={key} category={category ?? null} items={items} open={open} onToggleOpen={() => toggle(key)} {...rowProps} />;
          })}
        </div>
      )}
    </Card>
  );
}

interface AlertsProps {
  alerts: Alert[];
  projects: Map<string, Project>;
  onOpenDay: (date: string) => void;
  onView: (view: View) => void;
}

/** สีไฮไลต์งานติดดาวเหมือนบนปฏิทิน: สีหมวด > สีวิชา > สีเหลือง */
function hotClass(a: Alert, projects: Map<string, Project>) {
  if (!a.priority) return '';
  const p = a.projectId ? projects.get(a.projectId) : undefined;
  return ' hot' + taskColorClass(a.category, a.color, p);
}

export function AlertsCard({ alerts, projects, onOpenDay, onView }: AlertsProps) {
  const n = useCountUp(alerts.length);
  return (
    <Card title="แจ้งเตือน" count={alerts.length > 0 ? <span className="badge" aria-label={`${alerts.length} รายการ`}>{n}</span> : undefined} layer="front" area="alerts">
      {alerts.length === 0 ? (
        <MukiNote>ไม่มีงานเลยกำหนดหรือใกล้ถึงกำหนด</MukiNote>
      ) : (
        <ul className="alert-list scroll-y">
          {alerts.map((a) => (
            <li key={`${a.kind}-${a.id}`}>
              <button type="button" className={`alert-row ${a.kind}` + hotClass(a, projects)} onClick={() => (a.kind === 'project' ? onView('projects') : onOpenDay(a.date))}>
                <span className="pip" aria-hidden="true" />
                <strong>
                  {a.priority && <svg className="alert-star" viewBox="0 0 24 24" role="img" aria-label="สำคัญ"><path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" /></svg>}
                  {a.title}
                </strong>
                <small>{a.label}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

const CELEBRATE_MS = 1500;

export function ProgressRingCard({ summary }: { summary: TodaySummary }) {
  const R = 46;
  const C = 2 * Math.PI * R;
  const ringRef = useRef<HTMLDivElement>(null);
  const prevPct = useRef(summary.pct);
  const [party, setParty] = useState(false);
  const allDone = summary.total > 0 && summary.pct === 100;
  const pct = useCountUp(summary.pct);

  // ฉลองเฉพาะตอนที่เพิ่งไปถึง 100% (ไม่ใช่ตอนเปิดหน้ามาเจอ 100% อยู่แล้ว) และวันละครั้ง
  useEffect(() => {
    const from = prevPct.current;
    prevPct.current = summary.pct;
    if (!allDone || from === 100 || getCelebratedDay() === todayYmd()) return;
    setCelebratedDay(todayYmd());
    // รอวงแหวนกับตัวเลขนับจนเต็มก่อนฉลอง
    const start = window.setTimeout(() => { setParty(true); celebrate('stars', ringRef.current); }, 620);
    const stop = window.setTimeout(() => setParty(false), 620 + CELEBRATE_MS);
    return () => { window.clearTimeout(start); window.clearTimeout(stop); };
  }, [summary.pct, allDone]);

  return (
    <Card title="วันนี้ไปถึงไหน" layer="front" area="ring">
      <CardCat />
      <div className="ring-body">
        <div ref={ringRef} className={'ring' + (party ? ' celebrate' : '')} role="img" aria-label={`วันนี้ทำเสร็จ ${summary.done} จาก ${summary.total} งาน`}>
          <svg viewBox="0 0 116 116" aria-hidden="true">
            <circle className="track" cx="58" cy="58" r={R} />
            <circle className="value" cx="58" cy="58" r={R} strokeDasharray={C} strokeDashoffset={C * (1 - pct / 100)} />
          </svg>
          <b aria-hidden="true">{pct}%</b>
        </div>
        <p className={'ring-note' + (allDone ? ' all-done' : '')} aria-live="polite">
          {allDone ? `ครบทั้ง ${summary.total} งานแล้ว เก่งมาก!` : summary.total ? `เสร็จ ${summary.done} จาก ${summary.total} งาน` : 'ยังไม่มีงานวันนี้'}
        </p>
      </div>
    </Card>
  );
}

interface ProjectsProps {
  projects: Project[];
  tasks: Task[];
  onView: (view: View) => void;
}

const SUMMARY_LIMIT = 3;

export function ProjectsSummaryCard({ projects, tasks, onView }: ProjectsProps) {
  const list = [...projects].sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999')).slice(0, SUMMARY_LIMIT);
  return (
    <Card
      title="วิชาและโปรเจกต์" layer="front" area="projects"
      action={projects.length > 0 ? <button type="button" className="card-link" onClick={() => onView('projects')}>ดูทั้งหมด</button> : undefined}
    >
      {list.length === 0 ? (
        <div>
          <MukiNote>ยังไม่มีวิชาหรือโปรเจกต์</MukiNote>
          <button type="button" className="text-btn" onClick={() => onView('projects')}>เพิ่มวิชาหรือโปรเจกต์</button>
        </div>
      ) : (
        <ul className="proj-mini">
          {list.map((p) => {
            const s = projectStats(p, tasks);
            const pct = s.total ? Math.round((s.done / s.total) * 100) : 0;
            return (
              <li key={p.id} className={`pc-${p.color}`}>
                <button type="button" onClick={() => onView('projects')}>
                  <span className="row"><b>{p.name}</b><span>{p.due ? dueLabel(p.due) : 'ไม่มีกำหนด'}</span></span>
                  <span className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={`${p.name} เสร็จ ${s.done} จาก ${s.total} งาน`}>
                    <span style={{ width: `${pct}%` }} />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

interface CompetitionsProps {
  items?: Competition[];
  status?: CardStatus;
  onRetry?: () => void;
}

/** แอปยังไม่มีแหล่งข้อมูลการแข่งขัน การ์ดจึงรับข้อมูลผ่าน props และแสดง empty state ไปก่อน */
export function CompetitionsCard({ items = [], status, onRetry }: CompetitionsProps) {
  return (
    <Card title="การแข่งขัน" layer="back" area="comp" status={status} errorMessage="โหลดรายการแข่งขันไม่สำเร็จ" onRetry={onRetry}>
      {items.length === 0 ? (
        <MukiNote>ยังไม่มีการแข่งขันที่หาเจอ</MukiNote>
      ) : (
        <ul className="comp-list scroll-y">
          {items.map((c) => (
            <li key={c.id}>
              <a href={c.url} target="_blank" rel="noreferrer">
                <strong>{c.name}</strong>
                <small>ปิดรับ {thaiDate(fromYmd(c.deadline), { day: 'numeric', month: 'short' })}</small>
              </a>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
