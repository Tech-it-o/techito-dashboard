import { useCallback, useEffect, useRef, useState } from 'react';
import type { Task } from '../lib/tasks';
import type { Project } from '../lib/projects';
import { hasLocalChanges, loadSyncBase, localTasksToMerge, mergeById, saveSyncBase, type ServerState, type SyncBase } from '../lib/sync';

const URL = '/api/assistant/state';
const PUSH_DELAY_MS = 600;
const POLL_MS = 5000;

type PutResult = { ok: true; version: number } | { ok: false };

async function fetchState(): Promise<ServerState | null> {
  try {
    const res = await fetch(URL);
    return res.ok ? ((await res.json()) as ServerState) : null;
  } catch {
    return null; // เซิร์ฟเวอร์ผู้ช่วยไม่ได้เปิด: ใช้ข้อมูลในเบราว์เซอร์ไปก่อน
  }
}

async function putState(tasks: Task[], projects: Project[], baseVersion: number): Promise<PutResult> {
  try {
    const res = await fetch(URL, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tasks, projects, baseVersion }),
    });
    return res.ok ? { ok: true, version: ((await res.json()) as { version: number }).version } : { ok: false };
  } catch {
    return { ok: false };
  }
}

/** ซิงก์งานและวิชากับไฟล์กลางบนเซิร์ฟเวอร์ผู้ช่วย (server/data/state.json) ที่บอท Discord ใช้ร่วมกัน
 *  - แก้ในแอป: ส่งขึ้นเซิร์ฟเวอร์ภายใน ~0.6 วินาที
 *  - ฝั่งบอทแก้: ดึงมาทุก 5 วินาทีและตอนกลับมาที่หน้าต่าง
 *  - แก้พร้อมกันสองฝั่ง: รวมกันตาม id (lib/sync.ts) ไม่มีฝั่งไหนหาย
 *  - เซิร์ฟเวอร์ปิด: แอปทำงานกับข้อมูลในเบราว์เซอร์ตามปกติ แล้วรวมขึ้นไปตอนซิงก์ได้ */
export function useServerSync(
  tasks: Task[], projects: Project[],
  setTasks: (t: Task[]) => void, setProjects: (p: Project[]) => void,
) {
  const base = useRef<SyncBase | null>(loadSyncBase());
  const latest = useRef({ tasks, projects });
  const running = useRef(false);
  const again = useRef(false);
  /** null = ยังไม่รู้, true = ซิงก์กับเซิร์ฟเวอร์ได้, false = เซิร์ฟเวอร์ปิด (ใช้ข้อมูลในเบราว์เซอร์ไปก่อน) */
  const [online, setOnline] = useState<boolean | null>(null);

  useEffect(() => { latest.current = { tasks, projects }; }, [tasks, projects]);

  const setBase = (b: SyncBase) => { base.current = b; saveSyncBase(b); };

  const sync = useCallback(async () => {
    if (running.current) { again.current = true; return; }
    running.current = true;
    // ข้อมูลฝั่งแอป ณ ตอนเริ่มซิงก์ ระหว่างรอเซิร์ฟเวอร์ผู้ใช้อาจแก้ต่อ ต้องไม่ทับสิ่งที่แก้ระหว่างนั้น
    const snap = latest.current;
    /** ตั้งข้อมูลจากการซิงก์ พร้อมใส่สิ่งที่ผู้ใช้แก้ระหว่างรอ (snap → ปัจจุบัน) กลับลงไป ถ้ามี */
    const adopt = (tasks: Task[], projects: Project[]) => {
      const now = latest.current;
      const t = now === snap ? tasks : mergeById(tasks, now.tasks, snap.tasks);
      const p = now === snap ? projects : mergeById(projects, now.projects, snap.projects);
      if (t !== now.tasks) setTasks(t);
      if (p !== now.projects) setProjects(p);
      latest.current = { tasks: t, projects: p };
    };
    try {
      const server = await fetchState();
      setOnline(server !== null);
      if (!server) return;
      const b = base.current;
      const localProjects = snap.projects;
      const localTasks = localTasksToMerge(b, server.version, snap.tasks);

      if (!hasLocalChanges(b, localTasks, localProjects)) {
        // ฝั่งแอปไม่ได้แก้อะไร: รับของเซิร์ฟเวอร์ถ้ามีเวอร์ชันใหม่
        if (b && b.version !== server.version) {
          setBase(server);
          adopt(server.tasks, server.projects);
        }
        return;
      }

      // ฝั่งแอปแก้: ถ้าเซิร์ฟเวอร์ไม่ได้เปลี่ยนตั้งแต่ซิงก์ล่าสุด ส่งของแอปขึ้นไปได้เลย ไม่งั้นรวมก่อน
      const upToDate = b !== null && b.version === server.version;
      const nextTasks = upToDate || server.version === 0 ? localTasks : mergeById(server.tasks, localTasks, b?.tasks ?? []);
      const nextProjects = upToDate || server.version === 0 ? localProjects : mergeById(server.projects, localProjects, b?.projects ?? []);
      const put = await putState(nextTasks, nextProjects, server.version);
      if (!put.ok) { again.current = true; return; } // เพิ่งมีอีกฝั่งแก้ (409) หรือส่งไม่สำเร็จ: ลองใหม่รอบหน้า
      setBase({ version: put.version, tasks: nextTasks, projects: nextProjects });
      if (nextTasks !== snap.tasks || nextProjects !== snap.projects || latest.current !== snap) adopt(nextTasks, nextProjects);
    } finally {
      running.current = false;
      if (again.current) {
        again.current = false;
        window.setTimeout(() => { void sync(); }, PUSH_DELAY_MS);
      }
    }
  }, [setTasks, setProjects]);

  // แก้ในแอป: รอให้หยุดแก้แป๊บหนึ่งแล้วค่อยส่ง
  useEffect(() => {
    const t = window.setTimeout(() => { void sync(); }, PUSH_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [tasks, projects, sync]);

  // ดึงของใหม่จากบอทเป็นระยะ และทันทีที่กลับมาที่หน้าต่างนี้
  useEffect(() => {
    const id = window.setInterval(() => { if (!document.hidden) void sync(); }, POLL_MS);
    const onFocus = () => { void sync(); };
    window.addEventListener('focus', onFocus);
    return () => { window.clearInterval(id); window.removeEventListener('focus', onFocus); };
  }, [sync]);

  return { online };
}
