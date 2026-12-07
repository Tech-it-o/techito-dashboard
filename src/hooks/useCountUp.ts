import { useEffect, useRef, useState } from 'react';
import { useMotionReduced } from '../lib/motion';

const DURATION_MS = 700;
const easeOut = (t: number) => 1 - (1 - t) ** 3;

/** ตัวเลขที่ค่อย ๆ นับไปหาค่าจริง: ครั้งแรกนับจาก 0 ครั้งต่อไปนับจากค่าที่แสดงอยู่
 *  ถ้าลดการเคลื่อนไหวไว้ คืนค่าจริงทันที (ข้อความสำหรับ screen reader ให้ใช้ค่าจริงเสมอ) */
export function useCountUp(target: number) {
  const reduced = useMotionReduced();
  const [shown, setShown] = useState(0);
  const shownRef = useRef(0);

  useEffect(() => {
    if (reduced) { shownRef.current = target; return; }
    const from = shownRef.current;
    if (from === target) return;
    const start = performance.now();
    let raf = requestAnimationFrame(function step(now) {
      const t = Math.min((now - start) / DURATION_MS, 1);
      const v = Math.round(from + (target - from) * easeOut(t));
      shownRef.current = v;
      setShown(v);
      if (t < 1) raf = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(raf);
  }, [target, reduced]);

  return reduced ? target : shown;
}
