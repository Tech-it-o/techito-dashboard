import { useState, type FormEvent } from 'react';
import type { Project } from '../lib/projects';
import { getSheetSource, setSheetSource } from '../lib/preferences';
import { parseCsv, sheetCsvUrl, sheetRowsToTasks, type ImportedTask } from '../lib/sheetImport';

interface Props {
  project: Project;
  /** เพิ่มงานเข้าวิชา คืนจำนวนที่เพิ่มจริงและที่ข้ามเพราะมีอยู่แล้ว */
  onImport: (projectId: string, items: ImportedTask[]) => { added: number; skipped: number; markedDone: number };
}

type Status = { kind: 'idle' } | { kind: 'loading' } | { kind: 'done'; text: string } | { kind: 'error'; text: string };

/** เชื่อม Google Sheet กับวิชา แล้วดึงโจทย์เข้ามาเป็นงาน ดึงซ้ำได้เมื่อชีตอัปเดต */
export function SheetSync({ project, onImport }: Props) {
  const [linked, setLinked] = useState(() => getSheetSource(project.id));
  const [draft, setDraft] = useState('');
  const [status, setStatus] = useState<Status>({ kind: 'idle' });

  const pull = async (url: string) => {
    const csvUrl = sheetCsvUrl(url);
    if (!csvUrl) {
      setStatus({ kind: 'error', text: 'ลิงก์นี้ไม่ใช่ Google Sheet วางลิงก์ที่ขึ้นต้นด้วย docs.google.com/spreadsheets' });
      return;
    }
    setStatus({ kind: 'loading' });
    let text: string;
    try {
      const res = await fetch(csvUrl);
      text = await res.text();
      if (!res.ok || /^\s*</.test(text)) throw new Error('not csv');
    } catch {
      setStatus({ kind: 'error', text: 'เปิดชีตไม่ได้ ตั้งการแชร์เป็น "ทุกคนที่มีลิงก์ดูได้" แล้วลองอีกครั้ง' });
      return;
    }
    const items = sheetRowsToTasks(parseCsv(text));
    if (!items.length) {
      setStatus({ kind: 'error', text: 'ไม่พบโจทย์ในชีต ต้องมีคอลัมน์วันที่ (เช่น 2 Nov) และชื่อโจทย์' });
      return;
    }
    const { added, skipped, markedDone } = onImport(project.id, items);
    setSheetSource(project.id, url);
    setLinked(url);
    setDraft('');
    setStatus({
      kind: 'done',
      text: added
        ? [`เพิ่ม ${added} งาน`, markedDone && `ที่เลยวันแล้ว ${markedDone} งานทำเครื่องหมายเสร็จให้`, skipped && `มีอยู่แล้ว ${skipped} งาน`].filter(Boolean).join(' · ')
        : `ไม่มีโจทย์ใหม่ (มีครบทั้ง ${skipped} งานแล้ว)`,
    });
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = draft.trim();
    if (v) void pull(v);
  };

  const unlink = () => {
    setSheetSource(project.id, null);
    setLinked(null);
    setStatus({ kind: 'idle' });
  };

  const busy = status.kind === 'loading';

  return (
    <div className="sheet-sync">
      {linked ? (
        <div className="sheet-linked">
          <span className="sheet-label">เชื่อมกับ <a href={linked} target="_blank" rel="noreferrer">Google Sheet</a></span>
          <button type="button" className="text-btn" onClick={() => void pull(linked)} disabled={busy}>
            {busy ? 'กำลังดึงข้อมูล…' : 'ดึงข้อมูลล่าสุด'}
          </button>
          <button type="button" className="text-btn danger" onClick={unlink} disabled={busy}>เลิกเชื่อม</button>
        </div>
      ) : (
        <form className="sheet-form" onSubmit={submit}>
          <label className="field grow">
            <span>นำเข้างานจาก Google Sheet</span>
            <input
              type="url"
              value={draft}
              onChange={(e) => { setDraft(e.target.value); if (status.kind === 'error') setStatus({ kind: 'idle' }); }}
              placeholder="https://docs.google.com/spreadsheets/d/…"
            />
          </label>
          <button type="submit" className="primary-btn" disabled={busy || !draft.trim()}>
            {busy ? 'กำลังดึงข้อมูล…' : 'นำเข้า'}
          </button>
        </form>
      )}
      {status.kind === 'done' && <p className="sheet-status" role="status">{status.text}</p>}
      {status.kind === 'error' && <p className="sheet-status error" role="alert">{status.text}</p>}
    </div>
  );
}
