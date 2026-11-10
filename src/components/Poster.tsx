import { thaiDate } from '../lib/tasks';

/** พื้นหลังตกแต่ง: halftone ตัวอักษรยักษ์ และกรอบมุม */
export function PosterBackdrop() {
  return (
    <div className="backdrop" aria-hidden="true">
      <i className="dots" />
      <span className="ghost">TECHITO</span>
      <i className="mark tl" /><i className="mark tr" /><i className="mark bl" /><i className="mark br" />
    </div>
  );
}

/** ตัวละครหลัก: pointer-events ปิดอยู่ใน CSS เพื่อไม่ให้บังการคลิก */
export function CharacterLayer({ variant }: { variant: 'stage' | 'peek' | 'welcome' }) {
  return (
    <div className={`character character-${variant}`} aria-hidden="true">
      <div className="character-float">
        <img src="/images/character.png" alt="" width={1047} height={1800} draggable={false} />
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
