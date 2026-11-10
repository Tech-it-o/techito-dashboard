import { fromYmd } from '../lib/parser';
import { thaiDate, todayYmd, type Task } from '../lib/tasks';
import { dueLabel, projectStats, type Project } from '../lib/projects';
import type { Alert, Competition, TodaySummary } from '../lib/dashboard';
import type { View } from './TopNav';
import { Card, MukiNote, type CardStatus } from './Card';
import { TaskRow } from './TaskRow';

interface TodayProps {
  summary: TodaySummary;
  projects: Map<string, Project>;
  flashId: string | null;
  onOpenDay: (date: string) => void;
  onToggleDone: (task: Task, done: boolean) => void;
  onDelete: (task: Task) => void;
}

export function TodayTasksCard({ summary, projects, flashId, onOpenDay, onToggleDone, onDelete }: TodayProps) {
  const label = thaiDate(new Date(), { weekday: 'short', day: 'numeric', month: 'short' });
  return (
    <Card
      title="Task วันนี้" count={label} layer="back" tuck="right" area="tasks"
      action={<button type="button" className="card-link" onClick={() => onOpenDay(todayYmd())}>เปิดปฏิทิน</button>}
    >
      {summary.total === 0 ? (
        <MukiNote mood="happy">วันนี้ไม่มี task แล้ว! บอก Muki เพื่อเพิ่มงานได้เลย</MukiNote>
      ) : (
        <ul className="task-list scroll-y">
          {summary.tasks.map((t) => (
            <TaskRow key={t.id} task={t} project={t.projectId ? projects.get(t.projectId) : undefined} flash={t.id === flashId} onToggleDone={onToggleDone} onDelete={onDelete} />
          ))}
        </ul>
      )}
    </Card>
  );
}

interface AlertsProps {
  alerts: Alert[];
  onOpenDay: (date: string) => void;
  onView: (view: View) => void;
}

export function AlertsCard({ alerts, onOpenDay, onView }: AlertsProps) {
  return (
    <Card title="แจ้งเตือน" count={alerts.length > 0 ? <span className="badge">{alerts.length}</span> : undefined} layer="front" area="alerts">
      {alerts.length === 0 ? (
        <MukiNote>ไม่มีงานเลยกำหนดหรือใกล้ถึงกำหนด</MukiNote>
      ) : (
        <ul className="alert-list scroll-y">
          {alerts.map((a) => (
            <li key={`${a.kind}-${a.id}`}>
              <button type="button" className={`alert-row ${a.kind}`} onClick={() => (a.kind === 'project' ? onView('projects') : onOpenDay(a.date))}>
                <span className="pip" aria-hidden="true" />
                <strong>{a.title}</strong>
                <small>{a.label}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function ProgressRingCard({ summary }: { summary: TodaySummary }) {
  const R = 46;
  const C = 2 * Math.PI * R;
  return (
    <Card title="วันนี้ไปถึงไหน" layer="front" area="ring">
      <div className="ring-body">
        <div className="ring" role="img" aria-label={`วันนี้ทำเสร็จ ${summary.done} จาก ${summary.total} งาน`}>
          <svg viewBox="0 0 116 116" aria-hidden="true">
            <circle className="track" cx="58" cy="58" r={R} />
            <circle className="value" cx="58" cy="58" r={R} strokeDasharray={C} strokeDashoffset={C * (1 - summary.pct / 100)} />
          </svg>
          <b aria-hidden="true">{summary.pct}%</b>
        </div>
        <p className="ring-note">{summary.total ? `เสร็จ ${summary.done} จาก ${summary.total} งาน` : 'ยังไม่มีงานวันนี้'}</p>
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
