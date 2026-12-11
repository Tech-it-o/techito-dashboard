import type { Task } from './tasks';
import type { Project } from './projects';

/** ข้อมูลชุดที่แอปกับเซิร์ฟเวอร์ตกลงกันล่าสุด (เก็บใน localStorage) ใช้หาว่าฝั่งแอปแก้อะไรไปบ้าง */
export interface SyncBase { version: number; tasks: Task[]; projects: Project[] }

export interface ServerState { version: number; tasks: Task[]; projects: Project[] }

const BASE_KEY = 'voice-planner.syncBase';

export function loadSyncBase(): SyncBase | null {
  try {
    const v = JSON.parse(localStorage.getItem(BASE_KEY) ?? 'null');
    return v && typeof v.version === 'number' && Array.isArray(v.tasks) && Array.isArray(v.projects) ? v : null;
  } catch {
    return null;
  }
}

export function saveSyncBase(base: SyncBase) {
  try { localStorage.setItem(BASE_KEY, JSON.stringify(base)); } catch { /* ignore */ }
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** รวมการแก้ฝั่งแอป (local เทียบกับ base) ลงบนข้อมูลล่าสุดของเซิร์ฟเวอร์ ตาม id:
 *  - ฝั่งแอปเพิ่ม: ใส่เพิ่ม  - ฝั่งแอปแก้: ใช้ของฝั่งแอป  - ฝั่งแอปลบ: ลบออก
 *  - ที่ฝั่งแอปไม่ได้แตะ: ใช้ของเซิร์ฟเวอร์ (รวมสิ่งที่บอท Discord เพิ่งเพิ่ม/แก้/ลบ) */
export function mergeById<T extends { id: string }>(server: T[], local: T[], base: T[]): T[] {
  const baseMap = new Map(base.map((x) => [x.id, x]));
  const localMap = new Map(local.map((x) => [x.id, x]));
  const out = server.filter((x) => !(baseMap.has(x.id) && !localMap.has(x.id)));
  const index = new Map(out.map((x, i) => [x.id, i]));
  for (const item of local) {
    const before = baseMap.get(item.id);
    if (before && same(before, item)) continue; // ฝั่งแอปไม่ได้แก้
    const at = index.get(item.id);
    if (at === undefined) {
      index.set(item.id, out.length);
      out.push(item);
    } else {
      out[at] = item;
    }
  }
  return out;
}

/** งานฝั่งแอปที่จะรวมขึ้นเซิร์ฟเวอร์: ถ้าเบราว์เซอร์นี้ยังไม่เคยซิงก์ (base เป็น null) และเซิร์ฟเวอร์มีข้อมูลแล้ว
 *  ให้ทิ้งงานตัวอย่างที่ยังไม่ถูกแตะ (sample: true) ไม่งั้นทุกเบราว์เซอร์ใหม่จะเพิ่มงานตัวอย่างชุดใหม่เข้าไปในข้อมูลจริง
 *  (งานตัวอย่างที่ผู้ใช้แก้แล้วจะไม่มี sample อีก จึงยังถูกส่งขึ้นไปตามปกติ) */
export function localTasksToMerge(base: SyncBase | null, serverVersion: number, tasks: Task[]): Task[] {
  return base === null && serverVersion > 0 ? tasks.filter((t) => !t.sample) : tasks;
}

export function hasLocalChanges(base: SyncBase | null, tasks: Task[], projects: Project[]) {
  return !base || !same(base.tasks, tasks) || !same(base.projects, projects);
}
