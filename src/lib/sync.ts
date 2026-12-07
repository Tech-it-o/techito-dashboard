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

export function hasLocalChanges(base: SyncBase | null, tasks: Task[], projects: Project[]) {
  return !base || !same(base.tasks, tasks) || !same(base.projects, projects);
}
