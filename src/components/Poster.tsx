import { useEffect, useRef } from 'react';
import { thaiDate } from '../lib/tasks';

/** พื้นหลังตกแต่ง: halftone ตัวอักษรยักษ์ และกรอบมุม
 *  ตัวอักษรเลื่อนขึ้นช้ากว่าเนื้อหาตอน scroll (ใช้ --scroll ใน CSS) ให้ฉากหลังดูลึก */
export function PosterBackdrop() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        el.style.setProperty('--scroll', String(Math.round(window.scrollY)));
      });
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf); };
  }, []);
  return (
    <div ref={ref} className="backdrop" aria-hidden="true">
      <i className="dots" />
      <span className="ghost">TECHITO</span>
      <i className="mark tl" /><i className="mark tr" /><i className="mark bl" /><i className="mark br" />
    </div>
  );
}

/** วงแหวนเวทจากปลายปากกา: วัดจากเลเยอร์วงแหวนใน PSD ต้นฉบับ (พิกัดของ character.png ขนาด 1047×1800) */
const RING = { cx: 517, cy: 422.9, rx: 621.5, ry: 166.2, tilt: -34.7 };

/** วงแหวนครึ่งหนึ่ง: ครึ่งหลังวางใต้รูป (ลอดหลังหัว) ครึ่งหน้าวางบนรูป (พาดหน้าอกผ่านปลายปากกา)
 *  ทั้งสองครึ่งใช้วงรีและจังหวะเดียวกัน แสงที่วิ่งจึงต่อกันเนียนตอนลอดหลังตัวละคร */
function MagicRing({ side, variant }: { side: 'back' | 'front'; variant: string }) {
  const clip = `ring-${variant}-${side}`;
  const ring = { rx: RING.rx, ry: RING.ry, pathLength: 1000 };
  return (
    <svg className={`char-ring ${side}`} viewBox="0 0 1047 1800" aria-hidden="true" focusable="false">
      <defs>
        {/* ใช้ filter ของ SVG แทน CSS filter เพราะ Safari ไม่รองรับ CSS filter บน element ข้างใน SVG */}
        <filter id={`${clip}-blur`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
        <clipPath id={clip}>
          {/* ในพิกัดของวงรี: y > 0 คือครึ่งล่าง (ฝั่งที่อยู่ใกล้คนดู) */}
          <rect x={-RING.rx - 40} y={side === 'front' ? 0 : -RING.ry - 40} width={RING.rx * 2 + 80} height={RING.ry + 40} />
        </clipPath>
      </defs>
      <g transform={`translate(${RING.cx} ${RING.cy}) rotate(${RING.tilt})`} clipPath={`url(#${clip})`}>
        {/* blur มีแค่ชั้น glow ที่นิ่ง จึงวาดครั้งเดียว ส่วนที่ขยับ (เส้นหลักเต้น แสงวิ่ง) ไม่มี filter
            แสงวิ่งใช้เส้นหนาโปร่งแสงซ้อนใต้เส้นบางแทน blur จึงไม่ต้องคำนวณ blur ใหม่ทุกเฟรม */}
        <ellipse className="ring-glow" {...ring} filter={`url(#${clip}-blur)`} />
        <ellipse className="ring-line" {...ring} />
        <ellipse className="ring-spark halo" {...ring} />
        <ellipse className="ring-spark" {...ring} />
        <ellipse className="ring-spark late halo" {...ring} />
        <ellipse className="ring-spark late" {...ring} />
      </g>
    </svg>
  );
}

/** ตัวละครหลัก: pointer-events ปิดอยู่ใน CSS เพื่อไม่ให้บังการคลิก */
export function CharacterLayer({ variant }: { variant: 'stage' | 'peek' | 'welcome' }) {
  return (
    <div className={`character character-${variant}`} aria-hidden="true">
      <div className="character-float">
        <MagicRing side="back" variant={variant} />
        <img src="/images/character.webp" alt="" width={1047} height={1800} draggable={false} />
        <MagicRing side="front" variant={variant} />
        {/* แขน มือ และปากกา (Folder 3 ใน PSD) วางทับวงแหวนครึ่งหน้า: วงแหวนลอดใต้ปากกา ไม่พาดทับ */}
        <img className="char-hand" src="/images/character-hand.webp" alt="" width={1047} height={1800} draggable={false} />
      </div>
    </div>
  );
}

export function PosterDate() {
  const now = new Date();
  return (
    <p className="poster-date" style={{ margin: 0 }}>
      <b>{String(now.getDate()).padStart(2, '0')}</b>
      <span>{thaiDate(now, { month: 'long', year: 'numeric' })}</span>
      <span>{thaiDate(now, { weekday: 'long' })}</span>
    </p>
  );
}
