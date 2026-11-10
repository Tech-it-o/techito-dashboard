import { useState, type FormEvent } from 'react';
import { fromYmd } from '../lib/parser';
import { byTime, thaiDate, todayYmd, type Task } from '../lib/tasks';
import {
  COLOR_NAME, PROJECT_COLORS, dueLabel, daysUntil, nextColor, projectStats,
  type Project, type ProjectColor, type ProjectKind,
} from '../lib/projects';
import { TaskRow } from './TaskRow';
import { SheetSync } from './SheetSync';
import type { ImportedTask } from '../lib/sheetImport';

const KIND_LABEL: Record<ProjectKind, string> = { subject: 'วิชา', project: 'โปรเจกต์' };

type Draft = Omit<Project, 'id'>;

interface Props {
  projects: Project[];
  tasks: Task[];
  flashId: string | null;
  onSaveProject: (p: Project | Draft) => void;
  onDeleteProject: (p: Project) => void;
  onAddTask: (task: Pick<Task, 'title' | 'date' | 'start' | 'projectId' | 'due'>) => void;
  onAssign: (taskId: string, projectId: string) => void;
  onImportTasks: (projectId: string, items: ImportedTask[]) => { added: number; skipped: number; markedDone: number };
  onToggleDone: (task: Task, done: boolean) => void;
  onDelete: (task: Task) => void;
  onSetDue: (task: Task, due: string | null) => void;
}

const short = (date: string) => thaiDate(fromYmd(date), { weekday: 'short', day: 'numeric', month: 'short' });

export function ProjectsView(props: Props) {
  const { projects, tasks, onSaveProject } = props;
  const [editing, setEditing] = useState<Project | 'new' | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const kinds: ProjectKind[] = ['subject', 'project'];
  const unassigned = tasks.filter((t) => !t.projectId && !t.done);

  return (
    <section className="view projects" aria-label="วิชาและโปรเจกต์">
      <div className="view-head">
        <h1>วิชาและโปรเจกต์</h1>
        {editing !== 'new' && (
          <button type="button" className="primary-btn" onClick={() => setEditing('new')}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
            เพิ่มวิชาหรือโปรเจกต์
          </button>
        )}
      </div>

      {editing === 'new' && (
        <ProjectForm
          initial={{ name: '', kind: 'subject', color: nextColor(projects), due: null }}
          onSave={(d) => { onSaveProject(d); setEditing(null); }}
          onCancel={() => setEditing(null)}
        />
      )}

      {projects.length === 0 && editing !== 'new' && (
        <div className="empty projects-empty">
          <p>ยังไม่มีวิชาหรือโปรเจกต์ เพิ่มวิชาที่เรียนเทอมนี้ หรือโปรเจกต์ที่วางแผนจะทำ แล้วผูกงานแต่ละชิ้นเข้าไป จะเห็นความคืบหน้าและกำหนดส่งรวมไว้ที่หน้านี้</p>
          <p>หรือบอก Muki ว่า “เพิ่มวิชาฟิสิกส์ สอบปลายภาค 15 ธันวาคม”</p>
        </div>
      )}

      {kinds.map((kind) => {
        const list = projects.filter((p) => p.kind === kind)
          .sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.name.localeCompare(b.name, 'th'));
        if (!list.length) return null;
        return (
          <div className="group" key={kind}>
            <h2>{KIND_LABEL[kind]} <span className="count">{list.length}</span></h2>
            <ul className="proj-list">
              {list.map((p) => editing !== 'new' && editing?.id === p.id ? (
                <li key={p.id}>
                  <ProjectForm
                    initial={p}
                    onSave={(d) => { onSaveProject({ ...d, id: p.id }); setEditing(null); }}
                    onCancel={() => setEditing(null)}
                  />
                </li>
              ) : (
                <ProjectItem
                  key={p.id}
                  project={p}
                  open={openId === p.id}
                  unassigned={unassigned}
                  onToggle={() => setOpenId(openId === p.id ? null : p.id)}
                  onEdit={() => setEditing(p)}
                  {...props}
                />
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}

interface ItemProps extends Props {
  project: Project;
  open: boolean;
  unassigned: Task[];
  onToggle: () => void;
  onEdit: () => void;
}

function ProjectItem({ project: p, open, unassigned, tasks, flashId, onToggle, onEdit, onDeleteProject, onAddTask, onAssign, onImportTasks, onToggleDone, onDelete, onSetDue }: ItemProps) {
  const s = projectStats(p, tasks);
  const pct = s.total ? Math.round((s.done / s.total) * 100) : 0;
  const dueSoon = p.due != null && daysUntil(p.due) <= 7;
  const bodyId = `proj-${p.id}`;

  return (
    <li className={`proj pc-${p.color}` + (open ? ' open' : '')}>
      <button type="button" className="proj-head" aria-expanded={open} aria-controls={bodyId} onClick={onToggle}>
        <span className="proj-name">
          <strong>{p.name}</strong>
          {p.note && <small>{p.note}</small>}
        </span>
        <span className="proj-progress">
          <span className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}
            aria-label={`${p.name} เสร็จ ${s.done} จาก ${s.total} งาน`}>
            <span style={{ width: `${pct}%` }} />
          </span>
          <span className="frac">{s.total ? `${s.done}/${s.total} งาน` : 'ยังไม่มีงาน'}</span>
        </span>
        <span className="proj-next">
          {s.overdue > 0 && <span className="late">ค้าง {s.overdue} งาน</span>}
          {s.next ? <>ถัดไป: {s.next.title} <span className="when">{short(s.next.date)}</span></>
            : s.total && s.done === s.total ? 'ทำครบทุกงานแล้ว' : ''}
        </span>
        <span className={'proj-due' + (dueSoon ? ' soon' : '')}>
          {p.due ? <><b>{thaiDate(fromYmd(p.due), { day: 'numeric', month: 'short' })}</b>{dueLabel(p.due)}</> : <span className="none">ไม่มีกำหนด</span>}
        </span>
        <svg className="caret" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>

      {open && (
        <div className="proj-body" id={bodyId}>
          {s.tasks.length > 0 ? (
            <DayGroups tasks={s.tasks} flashId={flashId} onToggleDone={onToggleDone} onDelete={onDelete} onSetDue={onSetDue} />
          ) : (
            <p className="empty">ยังไม่มีงานใน{KIND_LABEL[p.kind]}นี้ เพิ่มงานแรกด้านล่าง</p>
          )}

          <QuickAdd project={p} onAdd={onAddTask} />
          <SheetSync project={p} onImport={onImportTasks} />

          <div className="proj-actions">
            {unassigned.length > 0 && (
              <label className="assign">
                ย้ายงานเดิมเข้ามา
                <select value="" onChange={(e) => e.target.value && onAssign(e.target.value, p.id)}>
                  <option value="">เลือกงาน…</option>
                  {unassigned.map((t) => <option key={t.id} value={t.id}>{t.title} ({short(t.date)})</option>)}
                </select>
              </label>
            )}
            <span className="spacer" />
            <button type="button" className="text-btn" onClick={onEdit}>แก้ไข</button>
            <button type="button" className="text-btn danger" onClick={() => onDeleteProject(p)}>ลบ{KIND_LABEL[p.kind]}</button>
          </div>
        </div>
      )}
    </li>
  );
}

interface DayGroupsProps {
  tasks: Task[];
  flashId: string | null;
  onToggleDone: Props['onToggleDone'];
  onDelete: Props['onDelete'];
  onSetDue: Props['onSetDue'];
}

/** งานในวิชาแบ่งตามวัน: วันที่ผ่านไปแล้วและทำครบแล้วซ่อนไว้ กดดูได้ */
function DayGroups({ tasks, flashId, onToggleDone, onDelete, onSetDue }: DayGroupsProps) {
  const [showPast, setShowPast] = useState(false);
  const today = todayYmd();

  const groups = new Map<string, Task[]>();
  [...tasks].sort((a, b) => a.date.localeCompare(b.date) || byTime(a, b)).forEach((t) => {
    const g = groups.get(t.date);
    if (g) g.push(t); else groups.set(t.date, [t]);
  });
  const all = [...groups];
  const finished = ([date, list]: [string, Task[]]) => date < today && list.every((t) => t.done);
  const pastCount = all.filter(finished).length;
  const shown = showPast ? all : all.filter((g) => !finished(g));

  return (
    <div className="day-groups">
      {pastCount > 0 && (
        <button type="button" className="disclosure" aria-expanded={showPast} onClick={() => setShowPast(!showPast)}>
          {showPast ? 'ซ่อนวันที่ทำครบแล้ว' : `แสดงวันที่ทำครบแล้ว (${pastCount} วัน)`}
        </button>
      )}
      {shown.length === 0 && <p className="empty">ทำครบทุกงานแล้ว ยังไม่มีงานวันถัดไป</p>}
      {shown.map(([date, list]) => {
        const done = list.filter((t) => t.done).length;
        return (
          <section className="day-group" key={date} aria-label={thaiDate(fromYmd(date), { weekday: 'long', day: 'numeric', month: 'long' })}>
            <h3>
              {thaiDate(fromYmd(date), { weekday: 'short', day: 'numeric', month: 'short' })}
              {date === today && <span className="today-tag">วันนี้</span>}
              <span className="count">เสร็จ {done}/{list.length}</span>
            </h3>
            <ul className="task-list">
              {list.map((t) => (
                <TaskRow key={t.id} task={t} flash={t.id === flashId} onToggleDone={onToggleDone} onDelete={onDelete} onSetDue={onSetDue} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function QuickAdd({ project, onAdd }: { project: Project; onAdd: Props['onAddTask'] }) {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayYmd);
  const [time, setTime] = useState('');
  const [due, setDue] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = title.trim();
    if (!v || !date) return;
    const [h, m] = time.split(':').map(Number);
    onAdd({ title: v, date, start: time ? h * 60 + m : null, projectId: project.id, ...(due ? { due } : {}) });
    setTitle('');
    setTime('');
    setDue('');
  };

  return (
    <form className="quick-add" onSubmit={submit}>
      <input aria-label={`ชื่องานใน ${project.name}`} placeholder="เพิ่มงาน เช่น ทำการบ้านบทที่ 3" value={title} onChange={(e) => setTitle(e.target.value)} />
      <input type="date" aria-label="วันที่" value={date} onChange={(e) => setDate(e.target.value)} required />
      <input type="time" aria-label="เวลา (ไม่ใส่ก็ได้)" value={time} onChange={(e) => setTime(e.target.value)} />
      <label className="qa-due">
        <span>เดดไลน์</span>
        <input type="date" aria-label="เดดไลน์ (ไม่ใส่ก็ได้)" value={due} min={date} onChange={(e) => setDue(e.target.value)} />
      </label>
      <button type="submit" className="primary-btn" disabled={!title.trim()}>เพิ่มงาน</button>
    </form>
  );
}

function ProjectForm({ initial, onSave, onCancel }: { initial: Draft; onSave: (d: Draft) => void; onCancel: () => void }) {
  const [d, setD] = useState<Draft>(initial);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const name = d.name.trim();
    if (!name) return;
    onSave({ ...d, name, note: d.note?.trim() || undefined });
  };

  return (
    <form className={`proj-form pc-${d.color}`} onSubmit={submit}>
      <div className="seg" role="group" aria-label="ประเภท">
        {(['subject', 'project'] as const).map((k) => (
          <button key={k} type="button" aria-pressed={d.kind === k} onClick={() => set('kind', k)}>{KIND_LABEL[k]}</button>
        ))}
      </div>
      <label className="field grow">
        <span>ชื่อ{KIND_LABEL[d.kind]}</span>
        <input autoFocus required value={d.name} onChange={(e) => set('name', e.target.value)}
          placeholder={d.kind === 'subject' ? 'เช่น ฟิสิกส์ 1' : 'เช่น แอพจัดตารางงาน'} />
      </label>
      <label className="field">
        <span>{d.kind === 'subject' ? 'วันสอบ (ถ้ามี)' : 'กำหนดเสร็จ (ถ้ามี)'}</span>
        <input type="date" value={d.due ?? ''} onChange={(e) => set('due', e.target.value || null)} />
      </label>
      <label className="field grow">
        <span>โน้ต (ถ้ามี)</span>
        <input value={d.note ?? ''} onChange={(e) => set('note', e.target.value)}
          placeholder={d.kind === 'subject' ? 'เช่น เรียนวันอังคาร ห้อง 301' : 'เช่น เป้าหมายหรือขั้นตอนหลัก'} />
      </label>
      <fieldset className="swatches">
        <legend>สี</legend>
        {PROJECT_COLORS.map((c: ProjectColor) => (
          <label key={c} className={`sw pc-${c}`} title={COLOR_NAME[c]}>
            <input type="radio" name="color" value={c} checked={d.color === c} onChange={() => set('color', c)} aria-label={COLOR_NAME[c]} />
          </label>
        ))}
      </fieldset>
      <div className="form-actions">
        <button type="button" className="text-btn" onClick={onCancel}>ยกเลิก</button>
        <button type="submit" className="primary-btn" disabled={!d.name.trim()}>บันทึก</button>
      </div>
    </form>
  );
}
