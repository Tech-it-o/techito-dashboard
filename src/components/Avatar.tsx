import { useEffect, useState, type CSSProperties } from 'react';

export type Mood = 'idle' | 'listening' | 'happy' | 'sad' | 'sleep';

interface Props {
  mood?: Mood;
  speaking?: boolean;
  size?: 'sm' | 'md' | 'lg';
  /** ขยับได้ (กะพริบตา เปลี่ยนสีหน้า เด้ง) ปิดไว้เฉพาะรูปเล็กข้างข้อความในแชตที่เป็นแค่รูปโปรไฟล์ */
  live?: boolean;
  /** กรอบ: สติกเกอร์ไดคัท (ค่าเริ่มต้น) หรือวงกลมพื้นขาว (ใช้ในแผงแชต) */
  frame?: 'sticker' | 'circle';
}

/** สีหน้าดีใจ/เศร้าค้างอยู่นานเท่านี้หลังอารมณ์เปลี่ยนหรือพูดจบ แล้วกลับเป็นหน้าปกติ */
const EXPRESSION_MS = 1500;

/** Muki แมวดำใส่แว่น: ใช้รูป muki-avatar.png ตัวจริง แล้ววาดส่วนที่ขยับได้ทับตรงตำแหน่งในรูป (พิกัดของรูป 512×512)
 *  ตาซ้าย (132,257) ตาขวา (352,271) จมูก (236,284) สีขน #292929
 *  รูปเล็กข้างข้อความในแชตเป็นภาพนิ่ง (live = false) จุดอื่นขยับได้ทั้งหมด
 *  - เปลือกตาสีขน: กะพริบเป็นระยะ ปิดครึ่งตอนเศร้า ปิดสนิทตอนหลับ/ดีใจ
 *  - ตายิ้ม ^ ^ ตอนดีใจ เส้นตาหลับตอนนอน
 *  - ปากใต้จมูก: ขยับเปิดปิดตอนพูด อ้ายิ้มตอนดีใจ */
export function Avatar({ mood = 'idle', speaking = false, size = 'md', live = true, frame = 'sticker' }: Props) {
  // หน่วงการกะพริบแบบสุ่ม Muki หลายตัวบนจอจะได้ไม่กะพริบพร้อมกัน
  const [blink] = useState(() => ({ '--blink-delay': `${(-Math.random() * 5).toFixed(2)}s` }) as CSSProperties);

  // แผงแชตตั้ง mood ค้างไว้ตามข้อความล่าสุด (เช่น happy ตลอดหลังตอบสำเร็จ) จึงให้สีหน้าแสดงเฉพาะ
  // ตอนเพิ่งเปลี่ยนหรือกำลังพูด: ทุกครั้งที่ mood/การพูดเปลี่ยน ถือว่ายัง "ไม่นิ่ง" จนครบเวลาหลังพูดจบ
  const key = `${mood}${speaking ? ':speaking' : ''}`;
  const [settledKey, setSettledKey] = useState<string | null>(null);
  useEffect(() => {
    if (speaking) return;
    const t = window.setTimeout(() => setSettledKey(key), EXPRESSION_MS);
    return () => window.clearTimeout(t);
  }, [key, speaking]);
  const expressive = live && settledKey !== key;

  const cls = ['avatar', `mood-${mood}`, frame === 'circle' && 'circle', live ? 'live' : 'still', expressive && 'expr', speaking && 'speaking', size !== 'md' && size].filter(Boolean).join(' ');
  return (
    <div className={cls} aria-hidden="true" style={blink}>
      <svg viewBox="0 0 512 512" focusable="false">
        <image href="/images/muki-avatar.png" width="512" height="512" />
        {/* เปลือกตาคลุมตา (ซ้าย 79–184 × 225–289, ขวา 300–404 × 239–304) ไม่ใส่ rotate เพราะ transform-box: fill-box จะหมุนผิดจุด */}
        <g className="mk-lids">
          <ellipse cx="132" cy="257" rx="68" ry="46" />
          <ellipse cx="352" cy="271" rx="68" ry="46" />
        </g>
        <path className="mk-happy" d="M92 268 Q132 226 172 272 M312 282 Q352 240 392 286" />
        <path className="mk-sleep" d="M92 262 Q132 290 172 266 M312 276 Q352 304 392 280" />
        <path className="mk-mouth" d="M210 297 h52 q0 46 -26 46 q-26 0 -26 -46 Z" />
      </svg>
      {mood === 'sleep' && <span className="zzz"><i>z</i><i>z</i><i>z</i></span>}
    </div>
  );
}
