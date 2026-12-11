import type { ReactNode } from 'react';
import { assistantModel, type AiStatus } from '../lib/assistant';
import { Avatar } from './Avatar';
import { useCountUp } from '../hooks/useCountUp';

export type View = 'dashboard' | 'calendar' | 'tasks' | 'projects' | 'settings';

interface Props {
  view: View;
  openCount: number;
  aiStatus: AiStatus;
  onView: (view: View) => void;
}

const AI_LABEL: Record<AiStatus, { title: string; hint: string }> = {
  checking: { title: 'กำลังตรวจผู้ช่วย AI…', hint: '' },
  ready: { title: 'ผู้ช่วย AI พร้อม', hint: 'AI ตอบคำถามและจัดตารางให้' },
  'no-key': { title: 'ยังไม่ได้ตั้งค่า AI', hint: 'ใส่ GEMINI_API_KEY ใน server/.env แล้วรัน npm run ai ใหม่ ตอนนี้ใช้คำสั่งพื้นฐานแทน' },
  offline: { title: 'ผู้ช่วย AI ปิดอยู่', hint: 'รัน npm run ai เพื่อเปิด ตอนนี้ใช้คำสั่งพื้นฐานแทน' },
};

const ITEMS: { id: View; label: string; icon: ReactNode }[] = [
  { id: 'dashboard', label: 'แดชบอร์ด', icon: <><rect x="3.5" y="3.5" width="7.5" height="9" rx="2" /><rect x="13" y="3.5" width="7.5" height="5.5" rx="2" /><rect x="13" y="11" width="7.5" height="9.5" rx="2" /><rect x="3.5" y="14.5" width="7.5" height="6" rx="2" /></> },
  { id: 'calendar', label: 'ปฏิทิน', icon: <><rect x="3.5" y="5" width="17" height="15" rx="3" /><path d="M3.5 10h17M8 3v4M16 3v4" /></> },
  { id: 'tasks', label: 'งานทั้งหมด', icon: <><path d="M9 6h11M9 12h11M9 18h11" /><path d="m3.5 6 1.2 1.2L7 5M3.5 12l1.2 1.2L7 11M3.5 18l1.2 1.2L7 17" /></> },
  { id: 'projects', label: 'วิชาและโปรเจกต์', icon: <><path d="M4 19V7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1Z" /><path d="M8 13h8M8 16.5h5" /></> },
  { id: 'settings', label: 'ตั้งค่า', icon: <><path d="M10.3 4.3c.4-1.8 3-1.8 3.4 0a1.7 1.7 0 0 0 2.6 1.1c1.5-.9 3.3.8 2.3 2.3a1.7 1.7 0 0 0 1.1 2.6c1.8.4 1.8 3 0 3.4a1.7 1.7 0 0 0-1.1 2.6c.9 1.5-.8 3.3-2.3 2.3a1.7 1.7 0 0 0-2.6 1.1c-.4 1.8-3 1.8-3.4 0a1.7 1.7 0 0 0-2.6-1.1c-1.5.9-3.3-.8-2.3-2.3a1.7 1.7 0 0 0-1.1-2.6c-1.8-.4-1.8-3 0-3.4a1.7 1.7 0 0 0 1.1-2.6c-.9-1.5.8-3.3 2.3-2.3 1 .6 2.3.1 2.6-1.1Z" /><circle cx="12" cy="12" r="3" /></> },
];

function OpenBadge({ count }: { count: number }) {
  const n = useCountUp(count);
  return <span className="badge" aria-label={`ค้าง ${count} งาน`}>{n}</span>;
}

export function TopNav({ view, openCount, aiStatus, onView }: Props) {
  const model = assistantModel();
  const ai = aiStatus === 'ready' && model
    ? { ...AI_LABEL.ready, hint: `${model} ตอบคำถามและจัดตารางให้` }
    : AI_LABEL[aiStatus];
  return (
    <nav className="topnav" aria-label="เมนูหลัก">
      <div className="brand">
        <Avatar />
        <div>
          <strong>Techito<span className="brand-long"> Tamani</span></strong>
          <small>Dashboard</small>
        </div>
      </div>

      <div className="nav-items">
        {ITEMS.map((item) => (
          <button key={item.id} type="button" aria-current={view === item.id ? 'page' : undefined} onClick={() => onView(item.id)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">{item.icon}</svg>
            <span className="nav-label">{item.label}</span>
            {item.id === 'tasks' && openCount > 0 && <OpenBadge count={openCount} />}
          </button>
        ))}
      </div>

      <div className={`ai-status ${aiStatus}`} role="status" title={ai.hint || undefined}>
        <span className="dot" aria-hidden="true" />
        <div>
          <strong>{ai.title}</strong>
          {ai.hint && <span>{ai.hint}</span>}
        </div>
      </div>
    </nav>
  );
}
