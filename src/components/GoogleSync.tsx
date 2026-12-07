import { useCallback, useEffect, useState } from 'react';

/** สถานะการซิงก์ Google Calendar จากเซิร์ฟเวอร์ AI (server/gcal.py) */
interface GcalStatus {
  hasClient: boolean;
  connected: boolean;
  running: boolean;
  lastSync: number | null;
  lastError: string | null;
  lastStats: Record<string, number> | null;
}

const POLL_MS = 10_000;

const STAT_LABEL: Record<string, string> = {
  pushed: 'ส่งงานใหม่ขึ้น Google',
  updatedGoogle: 'อัปเดตบน Google',
  deletedGoogle: 'ลบจาก Google',
  pulled: 'ดึงนัดใหม่จาก Google',
  updatedMuki: 'อัปเดตใน Muki',
  deletedMuki: 'ลบใน Muki',
};

function ago(sec: number) {
  const s = Math.max(0, Math.round(Date.now() / 1000 - sec));
  if (s < 60) return 'เมื่อสักครู่';
  if (s < 3600) return `${Math.floor(s / 60)} นาทีที่แล้ว`;
  return `${Math.floor(s / 3600)} ชั่วโมงที่แล้ว`;
}

/** ส่วน Google Calendar ในหน้าตั้งค่า: บอกว่าเชื่อมแล้วหรือยัง ซิงก์ล่าสุดเมื่อไร และกดซิงก์ทันทีได้ */
export function GoogleSync() {
  const [st, setSt] = useState<GcalStatus | null>(null);
  const [offline, setOffline] = useState(false);
  const [asked, setAsked] = useState(false);

  const load = useCallback(async (method: 'GET' | 'POST' = 'GET') => {
    try {
      const res = await fetch(method === 'POST' ? '/api/assistant/gcal/sync' : '/api/assistant/gcal', { method });
      if (!res.ok) throw new Error(String(res.status));
      setSt(await res.json() as GcalStatus);
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, []);

  useEffect(() => {
    const first = window.setTimeout(() => { void load(); }, 0);
    const id = window.setInterval(() => { if (!document.hidden) void load(); }, POLL_MS);
    return () => { window.clearTimeout(first); window.clearInterval(id); };
  }, [load]);

  const syncNow = async () => {
    setAsked(true);
    await load('POST');
    // ซิงก์ใช้เวลาไม่กี่วินาที: ถามสถานะซ้ำให้เห็นผล
    window.setTimeout(() => { void load(); setAsked(false); }, 4000);
  };

  const changes = st?.lastStats ? Object.entries(st.lastStats).filter(([, n]) => n > 0) : [];

  return (
    <fieldset className="setting-group gcal">
      <legend>Google Calendar</legend>
      <p className="setting-hint">ซิงก์สองทางกับปฏิทินหลักใน Google: งานทุกชิ้นใน Muki ขึ้นไปเป็นนัดบน Google และนัดใน Google เข้ามาเป็นงานใน Muki แก้หรือลบฝั่งไหน อีกฝั่งตาม</p>
      {offline ? (
        <p className="setting-note">ติดต่อเซิร์ฟเวอร์ AI ไม่ได้ เปิด <code>npm run ai</code> ก่อน</p>
      ) : !st ? (
        <p className="setting-hint">กำลังดูสถานะ…</p>
      ) : !st.connected ? (
        <div className="gcal-setup">
          <p className="gcal-state"><span className="gcal-dot off" aria-hidden="true" />ยังไม่ได้เชื่อม</p>
          <ol>
            <li className={st.hasClient ? 'done' : ''}>
              วางไฟล์ OAuth client ที่ <code>server/data/google-client.json</code>{st.hasClient && ' (มีแล้ว)'}
            </li>
            <li>รัน <code>npm run gcal-login</code> แล้วล็อกอิน Google ในเบราว์เซอร์ที่เปิดขึ้นมา</li>
          </ol>
          <p className="setting-hint">ขั้นตอนเต็มอยู่ใน <code>server/GOOGLE_CALENDAR.md</code> ล็อกอินเสร็จแล้วเซิร์ฟเวอร์เริ่มซิงก์เองภายในไม่กี่วินาที</p>
        </div>
      ) : (
        <div className="gcal-on">
          <p className="gcal-state">
            <span className={'gcal-dot' + (st.lastError ? ' err' : '')} aria-hidden="true" />
            {st.running || asked ? 'กำลังซิงก์…' : st.lastSync ? `เชื่อมแล้ว ซิงก์ล่าสุด${ago(st.lastSync)}` : 'เชื่อมแล้ว รอซิงก์ครั้งแรก'}
          </p>
          {st.lastError && <p className="setting-note">ซิงก์ไม่สำเร็จ: {st.lastError} (จะลองใหม่เองทุกนาที)</p>}
          {changes.length > 0 && (
            <p className="setting-hint">รอบล่าสุด: {changes.map(([k, n]) => `${STAT_LABEL[k] ?? k} ${n}`).join(', ')}</p>
          )}
          <button type="button" className="text-btn" onClick={syncNow} disabled={st.running || asked}>ซิงก์ตอนนี้</button>
        </div>
      )}
    </fieldset>
  );
}
