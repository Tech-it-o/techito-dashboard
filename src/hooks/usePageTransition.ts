import { useCallback, useEffect, useRef, useState } from 'react';
import { isMuted, playSfx } from '../lib/sounds';
import { motionReduced } from '../lib/motion';

/** ต้องตรงกับ --wipe-cover + ความหน่วงของชั้นที่สอง และ --wipe-reveal ใน styles.css */
const COVER_MS = 520;
const REVEAL_MS = 370;

export interface Wipe {
  x: number;
  y: number;
  phase: 'cover' | 'reveal';
  label: string;
}

/** ม่านเปลี่ยนหน้า: ขยายจากจุดที่กด สลับหน้าตอนจอถูกปิดสนิท แล้วเปิดออก */
export function usePageTransition() {
  const [wipe, setWipe] = useState<Wipe | null>(null);
  const timers = useRef<number[]>([]);
  const active = useRef(false);
  const origin = useRef({ x: window.innerWidth / 2, y: window.innerHeight / 2 });

  const clearTimers = useCallback(() => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  }, []);

  useEffect(() => {
    // จำจุดที่กดไว้ใช้เป็นจุดเริ่มม่าน ถ้ากดด้วยคีย์บอร์ดใช้กึ่งกลางปุ่มแทน
    const onClick = (e: MouseEvent) => {
      if (e.detail > 0) { origin.current = { x: e.clientX, y: e.clientY }; return; }
      const el = (e.target as Element | null)?.closest('button, a');
      if (!el) return;
      const r = el.getBoundingClientRect();
      origin.current = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    };
    document.addEventListener('click', onClick, true);
    return () => { document.removeEventListener('click', onClick, true); clearTimers(); };
  }, [clearTimers]);

  const cancel = useCallback(() => {
    clearTimers();
    active.current = false;
    setWipe(null);
  }, [clearTimers]);

  const run = useCallback((label: string, swap: () => void) => {
    const reduced = motionReduced();
    // กดซ้ำระหว่างม่านทำงาน หรือผู้ใช้ปิด animation: เปลี่ยนหน้าทันที
    if (reduced || active.current) { cancel(); swap(); return; }

    active.current = true;
    const sound = !isMuted();
    if (sound) playSfx('wipe');
    setWipe({ ...origin.current, phase: 'cover', label });
    timers.current.push(window.setTimeout(() => {
      swap();
      if (sound && !isMuted()) playSfx('reveal');
      setWipe((w) => (w ? { ...w, phase: 'reveal' } : w));
      timers.current.push(window.setTimeout(cancel, REVEAL_MS));
    }, COVER_MS));
  }, [cancel]);

  return { wipe, run, cancel };
}
