import type { AiStatus } from '../lib/assistant';

export type View = 'calendar' | 'tasks' | 'projects';

interface Props {
  view: View;
  openCount: number;
  aiStatus: AiStatus;
  onView: (view: View) => void;
}

const AI_LABEL: Record<AiStatus, { title: string; hint: string }> = {
  checking: { title: 'กำลังตรวจผู้ช่วย AI…', hint: '' },
  ready: { title: 'ผู้ช่วย AI พร้อม', hint: 'Claude ตอบคำถามและจัดตารางให้' },
  'no-key': { title: 'ยังไม่ได้ตั้งค่า AI', hint: 'ใส่ ANTHROPIC_API_KEY แล้วรัน npm run ai ตอนนี้ใช้คำสั่งพื้นฐานแทน' },
  offline: { title: 'ผู้ช่วย AI ปิดอยู่', hint: 'รัน npm run ai เพื่อเปิด ตอนนี้ใช้คำสั่งพื้นฐานแทน' },
};

export function Sidebar({ view, openCount, aiStatus, onView }: Props) {
  const ai = AI_LABEL[aiStatus];
  return (
    <nav className="sidebar" aria-label="เมนูหลัก">
      <div className="brand">
        {/* ดอกอัญชัน: กลีบม่วง ใจกลางเหลือง */}
        <svg className="logo" viewBox="0 0 32 32" aria-hidden="true">
          <path className="petal" d="M16 29C8.5 25.5 3.5 18.5 5.2 11.2 6.6 5.4 12.4 3.6 16 7.6 19.6 3.6 25.4 5.4 26.8 11.2 28.5 18.5 23.5 25.5 16 29Z" />
          <path className="heart" d="M16 26.5c-2.2-2.4-3.2-5.6-2.6-8.6.4-1.9 1.4-3 2.6-3s2.2 1.1 2.6 3c.6 3-.4 6.2-2.6 8.6Z" />
        </svg>
        <div>
          <strong>Muki</strong>
          <span>ตารางงานสั่งเสียง</span>
        </div>
      </div>

      <div className="nav-items">
        <button type="button" aria-current={view === 'calendar' ? 'page' : undefined} onClick={() => onView('calendar')}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="3" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg>
          ปฏิทิน
        </button>
        <button type="button" aria-current={view === 'tasks' ? 'page' : undefined} onClick={() => onView('tasks')}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11" /><path d="m3.5 6 1.2 1.2L7 5M3.5 12l1.2 1.2L7 11M3.5 18l1.2 1.2L7 17" /></svg>
          งานทั้งหมด
          {openCount > 0 && <span className="badge" aria-label={`ค้าง ${openCount} งาน`}>{openCount}</span>}
        </button>
        <button type="button" aria-current={view === 'projects' ? 'page' : undefined} onClick={() => onView('projects')}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19V7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1Z" /><path d="M8 13h8M8 16.5h5" /></svg>
          วิชาและโปรเจกต์
        </button>
      </div>

      <div className={`ai-status ${aiStatus}`} role="status">
        <span className="dot" aria-hidden="true" />
        <div>
          <strong>{ai.title}</strong>
          {ai.hint && <span>{ai.hint}</span>}
        </div>
      </div>
    </nav>
  );
}
