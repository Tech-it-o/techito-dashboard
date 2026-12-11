import { useEffect, useRef } from 'react';
import { isMuted, ownSfxJustPlayed, playSfx } from '../lib/sounds';
import { getClickEffect, getCursorTrail, PREFS_EVENT, type ClickEffect } from '../lib/preferences';
import { motionReduced } from '../lib/motion';
import { BURST_EVENT, type BurstDetail } from '../lib/celebrate';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  rot: number;
  spin: number;
  color: string;
}

/** ชิ้นส่วนของเอฟเฟกต์ตอนคลิก: เริ่มช้ากว่ากันได้ตาม delay */
type FxKind = 'stamp' | 'ring' | 'star' | 'ray' | 'mini' | 'heart';
interface Fx {
  kind: FxKind;
  x: number;
  y: number;
  age: number;
  delay: number;
  life: number;
  color: string;
  /** stamp: มุมเอียง, ray: ทิศของเส้นแสง */
  angle: number;
  /** ring: รัศมีสุดท้าย, star/mini: ขนาด, ray: ความยาว */
  size: number;
}

const MAX_PARTICLES = 32;
/** ระยะเมาส์ (px) ต่อการเกิดอุ้งเท้าหนึ่งรอย */
const SPAWN_EVERY = 64;
const GRAVITY = 55;
const MAX_FX = 48;
const STAMP_SIZE = 22;
const SPARKLE_RAYS = 8;
const SPARKLE_MINIS = 4;

const LIGHT = ['#8a4b9c', '#a877ba', '#cda6dc'];
const DARK = ['#cda6dc', '#e3cfec', '#ffffff'];

const rand = (min: number, max: number) => min + Math.random() * (max - min);

function drawPaw(ctx: CanvasRenderingContext2D, r: number) {
  ctx.beginPath();
  ctx.ellipse(0, r * 0.3, r * 0.55, r * 0.45, 0, 0, Math.PI * 2);
  for (const [x, y] of [[-0.68, -0.15], [-0.25, -0.62], [0.25, -0.62], [0.68, -0.15]]) {
    ctx.moveTo(x * r + r * 0.22, y * r);
    ctx.arc(x * r, y * r, r * 0.22, 0, Math.PI * 2);
  }
  ctx.fill();
}

function drawStar(ctx: CanvasRenderingContext2D, r: number) {
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(0, 0, r, 0);
  ctx.quadraticCurveTo(0, 0, 0, r);
  ctx.quadraticCurveTo(0, 0, -r, 0);
  ctx.quadraticCurveTo(0, 0, 0, -r);
  ctx.fill();
}

function drawHeart(ctx: CanvasRenderingContext2D, r: number) {
  ctx.beginPath();
  ctx.moveTo(0, r * 0.9);
  ctx.bezierCurveTo(-r * 1.3, 0, -r * 0.9, -r * 1.1, 0, -r * 0.45);
  ctx.bezierCurveTo(r * 0.9, -r * 1.1, r * 1.3, 0, 0, r * 0.9);
  ctx.fill();
}

function drawFx(ctx: CanvasRenderingContext2D, f: Fx, t: number) {
  const eased = 1 - (1 - t) ** 3;
  ctx.save();
  ctx.globalAlpha = (1 - t) ** 1.5;
  ctx.fillStyle = f.color;
  ctx.strokeStyle = f.color;
  switch (f.kind) {
    case 'stamp': {
      // ปั๊มลงจากใหญ่ ยุบตัวนิดหนึ่ง แล้วค้างก่อนจาง
      const s = t < 0.15 ? 1.5 - (t / 0.15) * 0.6 : t < 0.3 ? 0.9 + ((t - 0.15) / 0.15) * 0.1 : 1;
      const squash = t < 0.3 ? 0.08 : 0;
      ctx.globalAlpha = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
      ctx.translate(f.x, f.y);
      ctx.rotate(f.angle);
      ctx.scale(s * (1 + squash), s * (1 - squash));
      drawPaw(ctx, STAMP_SIZE);
      break;
    }
    case 'ring':
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(f.x, f.y, 10 + eased * f.size, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case 'star': {
      const s = t < 0.3 ? (t / 0.3) * 1.15 : 1.15 - (t - 0.3) * 0.5;
      ctx.translate(f.x, f.y);
      ctx.rotate(t * 1.4);
      drawStar(ctx, f.size * s);
      break;
    }
    case 'ray': {
      const r0 = 14 + eased * 22;
      const r1 = r0 + f.size * (1 - t);
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(f.x + Math.cos(f.angle) * r0, f.y + Math.sin(f.angle) * r0);
      ctx.lineTo(f.x + Math.cos(f.angle) * r1, f.y + Math.sin(f.angle) * r1);
      ctx.stroke();
      break;
    }
    case 'mini':
      ctx.translate(f.x, f.y);
      drawStar(ctx, f.size * Math.sin(t * Math.PI));
      break;
    case 'heart': {
      // ลอยขึ้นพร้อมส่ายไปมา ขยายเด้งตอนเกิด
      const pop = t < 0.2 ? (t / 0.2) * 1.2 : 1.2 - (t - 0.2) * 0.3;
      ctx.translate(f.x + Math.sin(t * Math.PI * 2 + f.angle) * 6, f.y - eased * 46);
      ctx.rotate(Math.sin(t * Math.PI * 2 + f.angle) * 0.25);
      drawHeart(ctx, f.size * pop);
      break;
    }
  }
  ctx.restore();
}

/** รอยอุ้งเท้าตามเมาส์ เอฟเฟกต์ตอนคลิก (เลือกได้ในหน้าตั้งค่า) และเสียงคลิก: ชั้น canvas ไม่รับการคลิก */
export function PointerEffects() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const dark = window.matchMedia('(prefers-color-scheme: dark)');
    const particles: Particle[] = [];
    const effects: Fx[] = [];
    let raf = 0;
    let last = 0;
    let lastX: number | null = null;
    let lastY = 0;
    let travelled = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(window.innerWidth * dpr);
      canvas.height = Math.round(window.innerHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const frame = (now: number) => {
      // timestamp ของเฟรมแรกอาจย้อนหลังเวลาที่จดตอน pointermove: ถ้าติดลบรัศมีจะติดลบ แล้ว ellipse จะ throw จน loop ตาย
      const dt = Math.max(0, Math.min((now - last) / 1000, 0.05));
      last = now;
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.age += dt;
        if (p.age >= p.life) { particles.splice(i, 1); continue; }
        p.vy += GRAVITY * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.spin * dt;

        const t = p.age / p.life;
        const pop = t < 0.18 ? t / 0.18 : 1 - (t - 0.18) * 0.35;
        ctx.save();
        ctx.globalAlpha = 1 - t * t;
        ctx.fillStyle = p.color;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        drawPaw(ctx, p.size * pop);
        ctx.restore();
      }

      for (let i = effects.length - 1; i >= 0; i--) {
        const f = effects[i];
        f.age += dt;
        if (f.age >= f.delay + f.life) { effects.splice(i, 1); continue; }
        const t = (f.age - f.delay) / f.life;
        if (t >= 0) drawFx(ctx, f, t);
      }
      // หยุด loop เมื่อไม่มีอะไรเหลือ จะได้ไม่กิน CPU ตอนเมาส์นิ่ง
      raf = particles.length || effects.length ? requestAnimationFrame(frame) : 0;
    };

    const startLoop = () => {
      if (raf) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };

    const palette = () => (dark.matches ? DARK : LIGHT);
    const pickColor = () => {
      const colors = palette();
      return colors[Math.floor(Math.random() * colors.length)];
    };

    const spawn = (x: number, y: number) => {
      if (particles.length >= MAX_PARTICLES) particles.shift();
      particles.push({
        x: x + rand(-6, 6),
        y: y + rand(-6, 6),
        vx: rand(-34, 34),
        vy: rand(-62, -14),
        age: 0,
        life: rand(0.6, 1.05),
        size: rand(9, 14),
        rot: rand(-0.5, 0.5),
        spin: rand(-0.8, 0.8),
        color: pickColor(),
      });
    };

    const addFx = (f: Omit<Fx, 'age'>) => {
      if (effects.length >= MAX_FX) effects.shift();
      effects.push({ ...f, age: 0 });
    };

    // อ่านค่าอุ้งเท้าตามเมาส์ครั้งเดียว แล้วอัปเดตเมื่อหน้าตั้งค่าเปลี่ยน (pointermove ถี่เกินกว่าจะอ่าน localStorage ทุกครั้ง)
    let trailOn = false;
    const readPrefs = () => { trailOn = getCursorTrail() && !motionReduced(); };
    readPrefs();

    const clickEffect = (kind: Exclude<ClickEffect, 'none'>, x: number, y: number) => {
      const [c0, c1, c2] = palette();
      if (kind === 'stamp') {
        addFx({ kind: 'stamp', x, y, delay: 0, life: 0.9, color: c0, angle: rand(-0.35, 0.35), size: STAMP_SIZE });
        addFx({ kind: 'ring', x, y, delay: 0.08, life: 0.5, color: c1, angle: 0, size: 36 });
      } else {
        addFx({ kind: 'star', x, y, delay: 0, life: 0.6, color: c0, angle: 0, size: 22 });
        for (let i = 0; i < SPARKLE_RAYS; i++) {
          addFx({ kind: 'ray', x, y, delay: 0, life: 0.45, color: c1, angle: (i / SPARKLE_RAYS) * Math.PI * 2 + 0.2, size: i % 2 ? 16 : 26 });
        }
        for (let i = 0; i < SPARKLE_MINIS; i++) {
          addFx({ kind: 'mini', x: x + rand(-40, 40), y: y + rand(-36, 30), delay: rand(0.05, 0.2), life: 0.5, color: [c0, c1, c2][i % 3], angle: 0, size: rand(5, 9) });
        }
      }
      startLoop();
    };

    /** เอฟเฟกต์ฉลองจาก celebrate(): อุ้งเท้ากระเด็น ประกายดาวเล็ก หรือดาวใหญ่ */
    const onBurst = (e: Event) => {
      if (motionReduced()) return;
      const { kind, x, y } = (e as CustomEvent<BurstDetail>).detail;
      const [c0, c1, c2] = palette();
      if (kind === 'paws') {
        for (let i = 0; i < 5; i++) {
          if (particles.length >= MAX_PARTICLES) particles.shift();
          const a = -Math.PI / 2 + (i - 2) * 0.55 + rand(-0.15, 0.15);
          const v = rand(120, 170);
          particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: rand(0.55, 0.8), size: rand(6, 9), rot: rand(-0.6, 0.6), spin: rand(-2, 2), color: pickColor() });
        }
      } else if (kind === 'hearts') {
        const pinks = ['#ff7ec8', '#ff9ad6', '#f25ae8'];
        for (let i = 0; i < 3; i++) {
          addFx({ kind: 'heart', x: x + (i - 1) * 16 + rand(-4, 4), y: y - 6 + rand(-4, 4), delay: i * 0.09, life: 0.95, color: pinks[i], angle: rand(0, Math.PI * 2), size: rand(6, 8.5) });
        }
      } else if (kind === 'sparkle') {
        for (let i = 0; i < 6; i++) {
          addFx({ kind: 'ray', x, y, delay: 0, life: 0.4, color: c0, angle: (i / 6) * Math.PI * 2 - Math.PI / 2, size: 10 });
        }
        for (let i = 0; i < 3; i++) {
          addFx({ kind: 'mini', x: x + rand(-22, 22), y: y + rand(-22, 18), delay: rand(0.05, 0.15), life: 0.45, color: [c0, c1, c2][i], angle: 0, size: rand(4, 6) });
        }
      } else {
        addFx({ kind: 'ring', x, y, delay: 0, life: 0.8, color: c1, angle: 0, size: 70 });
        addFx({ kind: 'ring', x, y, delay: 0.15, life: 0.8, color: c0, angle: 0, size: 100 });
        for (let i = 0; i < 12; i++) {
          addFx({ kind: 'ray', x, y, delay: 0.05, life: 0.6, color: i % 2 ? c1 : c0, angle: (i / 12) * Math.PI * 2, size: i % 2 ? 22 : 36 });
        }
        for (let i = 0; i < 10; i++) {
          const a = rand(0, Math.PI * 2);
          const d = rand(60, 110);
          addFx({ kind: 'mini', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, delay: rand(0.1, 0.5), life: 0.6, color: [c0, c1, c2][i % 3], angle: 0, size: rand(6, 11) });
        }
      }
      startLoop();
    };

    // ใช้ click (ไม่ใช่ pointerdown) เพื่อให้ Safari ยอมเล่นเสียง และฟังที่ window เพื่อให้ปุ่มปิดเสียงมีผลก่อน
    const onClick = (e: MouseEvent) => {
      if (e.detail === 0) return; // กดด้วยคีย์บอร์ด
      // ปุ่มที่มีเสียงและเอฟเฟกต์ของตัวเอง (ติ๊กงาน ติดดาว) ไม่ต้องซ้อนเสียงคลิก
      if ((e.target as Element | null)?.closest?.('[data-own-fx]')) return;
      const onMic = (e.target as Element | null)?.closest?.('.mic');
      if (!onMic && !isMuted() && !ownSfxJustPlayed()) playSfx('click');
      const { clientX: x, clientY: y } = e;
      // รอให้ตัวเลือกในหน้าตั้งค่าบันทึกค่าก่อน (label จะติ๊ก radio หลัง click event นี้จบ) จะได้เห็นแบบที่เพิ่งเลือกทันที
      window.setTimeout(() => {
        const kind = getClickEffect();
        if (kind !== 'none' && !motionReduced()) clickEffect(kind, x, y);
      }, 0);
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || !trailOn) return;
      if (lastX == null) { lastX = e.clientX; lastY = e.clientY; return; }
      travelled += Math.hypot(e.clientX - lastX, e.clientY - lastY);
      lastX = e.clientX;
      lastY = e.clientY;
      if (travelled < SPAWN_EVERY) return;
      travelled = 0;
      spawn(e.clientX, e.clientY);
      startLoop();
    };

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('click', onClick);
    window.addEventListener(BURST_EVENT, onBurst);
    window.addEventListener(PREFS_EVENT, readPrefs);
    const systemMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    systemMotion.addEventListener('change', readPrefs);
    return () => {
      window.removeEventListener(PREFS_EVENT, readPrefs);
      systemMotion.removeEventListener('change', readPrefs);
      window.removeEventListener(BURST_EVENT, onBurst);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('click', onClick);
      cancelAnimationFrame(raf);
    };
  }, []);

  return <canvas ref={ref} className="cursor-particles" aria-hidden="true" />;
}
