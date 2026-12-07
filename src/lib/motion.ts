import { useSyncExternalStore } from 'react';
import { getDecor, getMotionPref, PREFS_EVENT } from './preferences';

const systemReduced = () => window.matchMedia('(prefers-reduced-motion: reduce)');

/** ควรลดภาพเคลื่อนไหวไหม: ตามที่ผู้ใช้เลือกในหน้าตั้งค่า หรือตามระบบถ้าเลือก "ตามระบบ" */
export function motionReduced(): boolean {
  const pref = getMotionPref();
  if (pref === 'reduced') return true;
  if (pref === 'full') return false;
  return systemReduced().matches;
}

/** ตั้ง data-motion บน <html> ให้ CSS ปิด animation ได้จากที่เดียว และอัปเดตเมื่อค่าเปลี่ยน */
export function initMotion() {
  const apply = () => { document.documentElement.dataset.motion = motionReduced() ? 'reduced' : 'full'; };
  apply();
  systemReduced().addEventListener('change', apply);
  window.addEventListener(PREFS_EVENT, apply);
}

function subscribe(cb: () => void) {
  const mq = systemReduced();
  mq.addEventListener('change', cb);
  window.addEventListener(PREFS_EVENT, cb);
  return () => { mq.removeEventListener('change', cb); window.removeEventListener(PREFS_EVENT, cb); };
}

/** ค่า motionReduced() แบบ React: render ใหม่เมื่อผู้ใช้หรือระบบเปลี่ยนค่า */
export function useMotionReduced() {
  return useSyncExternalStore(subscribe, motionReduced);
}

/** เปิดของตกแต่ง (แมว) ไว้ไหม ตามสวิตช์ในหน้าตั้งค่า */
export function useDecorOn() {
  return useSyncExternalStore(subscribe, getDecor);
}

/** ระบบตั้งให้ลดการเคลื่อนไหวไว้ไหม (ใช้บอกผู้ใช้ในหน้าตั้งค่า) */
export function useSystemReduced() {
  return useSyncExternalStore(subscribe, () => systemReduced().matches);
}
