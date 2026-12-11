import { isMuted, playSfx, type Sfx } from './sounds';

/** ชนิดของเอฟเฟกต์ฉลองที่วาดบน canvas ของ PointerEffects */
export type BurstKind = 'paws' | 'sparkle' | 'stars' | 'hearts';

export interface BurstDetail { kind: BurstKind; x: number; y: number }

export const BURST_EVENT = 'muki:burst';

/** ส่ง event นี้เพื่อให้แมวเดินผ่านขอบจอทันที (หน้าตั้งค่าใช้ตอนเพิ่งเปิดของตกแต่ง) */
export const WALK_CAT_EVENT = 'muki:walk-cat';

const SOUND: Record<BurstKind, Sfx> = { paws: 'done', sparkle: 'star', stars: 'cheer', hearts: 'meow' };

/** ฉลองที่กึ่งกลางของ element: เล่นเสียง (ถ้าไม่ปิดเสียง) และส่งเอฟเฟกต์ให้ชั้น canvas วาด */
export function celebrate(kind: BurstKind, el: Element | null) {
  if (!isMuted()) playSfx(SOUND[kind]);
  if (!el) return;
  const r = el.getBoundingClientRect();
  const detail: BurstDetail = { kind, x: r.left + r.width / 2, y: r.top + r.height / 2 };
  window.dispatchEvent(new CustomEvent(BURST_EVENT, { detail }));
}


/** ช่วงเวลาที่ยอมให้แถวงานเลื่อนแบบมี animation (หลังกดดาวหรือติ๊กเสร็จ) */
let reorderUntil = 0;
export function expectReorder(ms = 600) { reorderUntil = performance.now() + ms; }
export function reorderExpected() { return performance.now() < reorderUntil; }
