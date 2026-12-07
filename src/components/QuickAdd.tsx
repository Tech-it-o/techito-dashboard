import { useId, useState, type FormEvent, type KeyboardEvent } from 'react';
import { categoriesFor, taskCategory, todayYmd, type Task, type TaskCategory } from '../lib/tasks';
import { categoryName, PROJECT_COLORS, type Project, type ProjectColor } from '../lib/projects';

export type NewTask = Pick<Task, 'title' | 'date' | 'start' | 'projectId' | 'due' | 'category' | 'color'>;

const COLOR_NAME: Record<ProjectColor, string> = { violet: 'ม่วง', rose: 'ชมพู', teal: 'เขียวน้ำทะเล', amber: 'ส้ม', blue: 'น้ำเงิน', green: 'เขียว' };

interface Props {
  /** ฟอร์มในวิชา: งานผูกกับวิชานี้เสมอ */
  project?: Project;
  /** ฟอร์มนอกวิชา (หน้างานทั้งหมด): ให้เลือกวิชาได้ ค่าเริ่มต้นคือไม่ผูกวิชา */
  projects?: Project[];
  onAdd: (task: NewTask) => void;
  /** โหมดแก้ไข: เติมค่าจากงานเดิม ปุ่มเป็น "บันทึก" และมีปุ่มยกเลิก */
  initial?: Task;
  onCancel?: () => void;
}

const toHm = (min: number | null) => (min == null ? '' : `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`);

/** แถบเพิ่มงานด้วยมือ: ชื่องาน วันที่ เวลา เดดไลน์ หมวด สี และวิชา (ถ้าไม่ได้อยู่ในวิชา)
 *  ใช้ฟอร์มเดียวกันตอนแก้งาน เพื่อให้แก้ได้ทุกอย่างเหมือนตอนเพิ่ม */
export function QuickAdd({ project, projects = [], onAdd, initial, onCancel }: Props) {
  const editing = Boolean(initial);
  const [title, setTitle] = useState(initial?.title ?? '');
  const [date, setDate] = useState(initial?.date ?? todayYmd());
  const [time, setTime] = useState(toHm(initial?.start ?? null));
  const [due, setDue] = useState(initial?.due ?? '');
  const [category, setCategory] = useState<TaskCategory | ''>(initial ? taskCategory(initial) ?? '' : '');
  const [projectId, setProjectId] = useState(initial?.projectId ?? '');
  const [color, setColor] = useState<ProjectColor | ''>(initial?.color ?? '');
  const colorName = useId();

  // หมวดที่เลือกได้: หมวดพื้นฐาน + หมวดที่ตั้งเองของวิชาที่เลือก
  const chosen = project ?? projects.find((p) => p.id === projectId);
  const options = categoriesFor(chosen?.categories);
  const pickedCategory = options.includes(category) ? category : ''; // เปลี่ยนวิชาแล้วหมวดเดิมไม่มี: กลับเป็นไม่ระบุ

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = title.trim();
    if (!v || !date) return;
    const [h, m] = time.split(':').map(Number);
    const pid = project?.id ?? (projectId || undefined);
    // สีตั้งได้เฉพาะงานที่ไม่มีหมวด งานที่มีหมวดใช้สีของหมวด
    const c = !pickedCategory && color ? color : undefined;
    onAdd({ title: v, date, start: time ? h * 60 + m : null, projectId: pid, due: due || undefined, category: pickedCategory || undefined, color: c });
    if (editing) return;
    setTitle('');
    setTime('');
    setDue('');
    setCategory(''); // กันงานถัดไปติดหมวดเดิมโดยไม่ตั้งใจ
    setColor('');
  };

  const onKey = (e: KeyboardEvent<HTMLFormElement>) => {
    if (e.key === 'Escape' && onCancel) { e.preventDefault(); onCancel(); }
  };

  return (
    <form className={'quick-add' + (editing ? ' editing' : '')} onSubmit={submit} onKeyDown={onKey} aria-label={editing ? `แก้งาน ${initial?.title}` : undefined}>
      {!project && (
        <select className="qa-cat" aria-label="วิชาหรือโปรเจกต์" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
          <option value="">ไม่ผูกวิชา</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      )}
      <select className="qa-cat" aria-label="หมวดงาน" value={pickedCategory} onChange={(e) => setCategory(e.target.value)}>
        <option value="">ไม่ระบุหมวด</option>
        {options.map((c) => <option key={c} value={c}>{categoryName(c, chosen)}</option>)}
      </select>
      <input
        className="qa-title"
        aria-label={project ? `ชื่องานใน ${project.name}` : 'ชื่องาน'}
        placeholder={project ? 'เพิ่มงาน เช่น ทำการบ้านบทที่ 3' : 'เพิ่มงาน เช่น นัดกินข้าวกับเพื่อน'}
        value={title}
        autoFocus={editing}
        onChange={(e) => setTitle(e.target.value)}
      />
      <input type="date" aria-label="วันที่" value={date} onChange={(e) => setDate(e.target.value)} required />
      <input type="time" aria-label="เวลา (ไม่ใส่ก็ได้)" value={time} onChange={(e) => setTime(e.target.value)} />
      <label className="qa-due">
        <span>เดดไลน์</span>
        <input type="date" aria-label="เดดไลน์ (ไม่ใส่ก็ได้)" value={due} min={date} onChange={(e) => setDue(e.target.value)} />
      </label>
      {!pickedCategory && (
        <fieldset className="swatches small qa-color">
          <legend>สีไฮไลต์</legend>
          <label className="sw sw-auto" title="ตามวิชา หรือเหลืองถ้าไม่มีวิชา">
            <input type="radio" name={colorName} checked={color === ''} onChange={() => setColor('')} aria-label="สีอัตโนมัติ (ตามวิชา หรือเหลืองถ้าไม่มีวิชา)" />
          </label>
          {PROJECT_COLORS.map((c) => (
            <label key={c} className={`sw pc-${c}`} title={COLOR_NAME[c]}>
              <input type="radio" name={colorName} checked={color === c} onChange={() => setColor(c)} aria-label={`สี${COLOR_NAME[c]}`} />
            </label>
          ))}
        </fieldset>
      )}
      <span className="qa-buttons">
        {onCancel && <button type="button" className="text-btn" onClick={onCancel}>ยกเลิก</button>}
        <button type="submit" className="primary-btn" disabled={!title.trim()}>{editing ? 'บันทึก' : 'เพิ่มงาน'}</button>
      </span>
    </form>
  );
}
