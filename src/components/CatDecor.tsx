import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { motionReduced, useDecorOn, useMotionReduced } from '../lib/motion';
import { celebrate, WALK_CAT_EVENT } from '../lib/celebrate';

/* แมวสไตล์สติกเกอร์ kawaii: ตัวดำ เส้นขอบดำหนา สีเรียบ ตาจุดกลมโต ปาก ω หนวด และลายบนหน้าผาก
   รอบตัวมีขอบสติกเกอร์สีอ่อน (filter) เพื่อไม่ให้แมวดำจมไปกับการ์ดสีเข้ม */

/** ขอบสติกเกอร์: ขยายเงาของรูปทรงออก แล้วระบายสี --cat-sticker ไว้ข้างใต้ */
function StickerFilter({ id }: { id: string }) {
  return (
    <filter id={id} x="-15%" y="-25%" width="130%" height="150%">
      <feMorphology in="SourceAlpha" operator="dilate" radius="2.4" result="grow" />
      <feFlood className="cat-sticker-flood" result="paint" />
      <feComposite in="paint" in2="grow" operator="in" result="edge" />
      <feMerge><feMergeNode in="edge" /><feMergeNode in="SourceGraphic" /></feMerge>
    </filter>
  );
}

/** หน้าแมว (จุดกึ่งกลางระหว่างตาอยู่ที่ 0,0): ตาจุดกลม/ตายิ้ม ^ ^ ปาก ω / ปากอ้าตอนร้อง แก้ม หนวด ลายหน้าผาก */
function CatFace() {
  return (
    <g className="cat-face">
      <path className="cat-stripes" d="M-6 -24v4 M-2 -25v4.5 M2 -25v4.5 M6 -24v4 M-4 -17v3 M0 -17.5v3.2 M4 -17v3" />
      <path className="cat-whiskers" d="M-48 -2 L-37 0 M-49 5 L-37 4 M48 -2 L37 0 M49 5 L37 4" />
      <g className="cat-eyes">
        <circle className="cat-eye" cx="-17" cy="0" r="6" />
        <circle className="cat-eye" cx="17" cy="0" r="6" />
        <circle className="cat-shine" cx="-15" cy="-2" r="1.8" />
        <circle className="cat-shine" cx="19" cy="-2" r="1.8" />
      </g>
      <path className="cat-happy" d="M-23 1.5 q6 -7 12 0 M11 1.5 q6 -7 12 0" />
      <ellipse className="cat-blush" cx="-26" cy="8" rx="4.2" ry="2.4" />
      <ellipse className="cat-blush" cx="26" cy="8" rx="4.2" ry="2.4" />
      <path className="cat-mouth" d="M-6 6 q3 4 6 0 q3 4 6 0" />
      <path className="cat-mouth-open" d="M-4.5 5.5 h9 q0 7.5 -4.5 7.5 q-4.5 0 -4.5 -7.5 Z" />
    </g>
  );
}

/** หางเส้นหนา: เส้นขอบดำวาดก่อน แล้วทับด้วยสีขน */
function Tail({ d }: { d: string }) {
  return (
    <>
      <path className="cat-tail-line" d={d} />
      <path className="cat-tail-fur" d={d} />
    </>
  );
}

const MEOW_MS = 650;

/** ท่ากระโดดดีใจ: สั่งผ่าน Web Animations จึงเริ่มใหม่ได้ทุกครั้งที่กด แม้กดรัว ๆ */
const HOP: Keyframe[] = [
  { translate: '0 0' }, { translate: '0 -10px', offset: 0.35 }, { translate: '0 0', offset: 0.7 }, { translate: '0 -2px', offset: 0.85 }, { translate: '0 0' },
];

/** กดที่แมว: ร้องเมี้ยว (ถ้าไม่ปิดเสียง) หัวใจลอย แมวกระโดด และใส่ class "meow" ให้ยิ้มตาปิดอ้าปากร้อง */
function useMeow() {
  const [meowing, setMeowing] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const onMeow = (e: MouseEvent<SVGElement>) => {
    e.stopPropagation();
    celebrate('hearts', e.currentTarget);
    if (!motionReduced()) e.currentTarget.animate(HOP, { duration: MEOW_MS - 100, easing: 'cubic-bezier(.3,1.4,.5,1)' });
    setMeowing(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMeowing(false), MEOW_MS);
  };
  return { meowing, onMeow };
}

/** แมวดำโผล่หัวแอบมองจากหลังขอบการ์ด "วันนี้ไปถึงไหน" มีปลายหางโผล่แกว่งอยู่ข้าง ๆ
 *  กะพริบตา และแอบมุดลงหลังการ์ดเป็นครั้งคราว ชี้เมาส์ที่การ์ดแล้วยิ้มตาปิด ^ ^ และกระดิกหางเร็วขึ้น
 *  ขอบล่างของภาพ (y = 60) ตรงกับขอบบนของการ์ด ภาพตัดส่วนที่ต่ำกว่านั้น จึงเหมือนมุดลงหลังการ์ด
 *  ตัวแมวจึงต้องยาวเลยขอบล่างลงไป เผื่อจังหวะยืดตัว/เด้งขึ้น */
export function CardCat() {
  const on = useDecorOn();
  const { meowing, onMeow } = useMeow();
  if (!on) return null;
  return (
    <svg className={'card-cat' + (meowing ? ' meow' : '')} viewBox="-6 -8 136 68" aria-hidden="true" focusable="false" data-own-fx="">
      <defs><StickerFilter id="cc-sticker" /></defs>
      <g filter="url(#cc-sticker)">
        <g className="cc-peek">
          {/* ตัวและโคนหางยาวลงไปถึง y = 80 (ใต้ขอบการ์ด 20 หน่วย) ตอนแมวยืดตัวหรือเด้งขึ้น
              ปลายล่างกับขอบสติกเกอร์จะยังอยู่ใต้ขอบการ์ด ไม่โผล่ขึ้นมาให้เห็น */}
          <g className="cc-tail"><Tail d="M104 80 V62 C104 48 100 40 106 32 C110 27 117 29 115 35" /></g>
          <g className="cc-hop cat-hit" onClick={onMeow}>
            <path className="cat-fur" d="M14 80 V36 C14 26 17 19 21 15 Q22 4 30 8 L38 12 Q50 9 62 12 L70 8 Q78 4 79 15 C83 19 86 26 86 36 V80" />
            <path className="cat-ear-in" d="M24 17 Q25 10 30 12 L34 14 Q28 15 24 17 Z M76 17 Q75 10 70 12 L66 14 Q72 15 76 17 Z" />
            <g transform="translate(50 40)"><CatFace /></g>
          </g>
        </g>
      </g>
    </svg>
  );
}

const FIRST_WALK_MS: [number, number] = [25_000, 45_000];
const NEXT_WALK_MS: [number, number] = [120_000, 180_000];
const between = ([a, b]: [number, number]) => a + Math.random() * (b - a);

/** แมวดำตัวกลม ๆ เดินผ่านขอบล่างของจอเป็นครั้งคราว หันหน้ามามองเรา และมีหัวใจลอยขึ้นระหว่างทาง
 *  กดทะลุได้ (pointer-events: none) และไม่เดินเมื่อปิดของตกแต่งหรือลดการเคลื่อนไหว */
export function WalkingCat() {
  const on = useDecorOn();
  const reduced = useMotionReduced();
  const [walk, setWalk] = useState<{ id: number; dir: 'ltr' | 'rtl' } | null>(null);
  const { meowing, onMeow } = useMeow();
  const enabled = on && !reduced;

  useEffect(() => {
    if (!enabled) return;
    let timer = 0;
    const start = () => {
      // แท็บถูกซ่อนอยู่: ไม่มีใครเห็น ค่อยลองใหม่รอบหน้า
      if (document.hidden) { schedule(NEXT_WALK_MS); return; }
      setWalk({ id: Date.now(), dir: Math.random() < 0.5 ? 'ltr' : 'rtl' });
    };
    const schedule = (range: [number, number]) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(start, between(range));
    };
    const now = () => { window.clearTimeout(timer); start(); };
    const onDone = () => schedule(NEXT_WALK_MS);
    schedule(FIRST_WALK_MS);
    window.addEventListener(WALK_CAT_EVENT, now);
    window.addEventListener('muki:walk-cat-done', onDone);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(WALK_CAT_EVENT, now);
      window.removeEventListener('muki:walk-cat-done', onDone);
    };
  }, [enabled]);

  if (!enabled || !walk) return null;
  return (
    <div className="walk-lane" aria-hidden="true">
      <div
        key={walk.id}
        className={`walker ${walk.dir}` + (meowing ? ' meow' : '')}
        onAnimationEnd={(e) => {
          if (e.animationName !== 'walk-across') return;
          setWalk(null);
          window.dispatchEvent(new Event('muki:walk-cat-done'));
        }}
      >
        <svg viewBox="0 -22 100 86" focusable="false" overflow="visible" data-own-fx="">
          <defs><StickerFilter id="wk-sticker" /></defs>
          <g filter="url(#wk-sticker)">
            <g className="wk-bob cat-hit" onClick={onMeow}>
              <g className="wk-tail"><Tail d="M26 44 C12 38 10 24 18 16" /></g>
              <g className="wk-legs back"><rect className="cat-fur" x="28" y="47" width="9" height="13" rx="4.5" /><rect className="cat-fur" x="52" y="47" width="9" height="13" rx="4.5" /></g>
              <path className="cat-fur" d="M24 42 C24 33 31 29 42 29 H60 C69 29 74 35 74 43 C74 51 68 55 60 55 H38 C29 55 24 50 24 42 Z" />
              <g className="wk-legs front"><rect className="cat-fur" x="36" y="47" width="9" height="13" rx="4.5" /><rect className="cat-fur" x="60" y="47" width="9" height="13" rx="4.5" /></g>
              <path className="cat-fur" d="M50 32 C50 22 52 16 56 13 Q57 4 63 7 L67 10 Q72 8.5 77 10 L81 7 Q87 4 88 13 C92 16 94 22 94 32 C94 42 85 48 72 48 C59 48 50 42 50 32 Z" />
              <path className="cat-ear-in" d="M58 14 Q59 8 63 10 L65.5 11.5 Q61 12.5 58 14 Z M86 14 Q85 8 81 10 L78.5 11.5 Q83 12.5 86 14 Z" />
              <g transform="translate(72 31) scale(.6)"><CatFace /></g>
              <path className="cat-tie" d="M68 47 h8 l-4 8 Z" />
            </g>
          </g>
          <path className="wk-heart" d="M72 -12 c-2.6-4.4-9-2.6-7.8 2.3 c.8 2.9 4.7 5.2 7.8 7.8 c3.1-2.6 7-4.9 7.8-7.8 c1.2-4.9-5.2-6.7-7.8-2.3 Z" />
        </svg>
      </div>
    </div>
  );
}
