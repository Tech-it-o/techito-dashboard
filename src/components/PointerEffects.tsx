import { useEffect, useRef } from 'react';
import { MUTE_KEY, playSfx } from '../lib/sounds';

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

const MAX_PARTICLES = 32;
/** ระยะเมาส์ (px) ต่อการเกิดอุ้งเท้าหนึ่งรอย */
const SPAWN_EVERY = 64;
const GRAVITY = 55;
const BURST_COUNT = 7;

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

const isMuted = () => {
  try { return localStorage.getItem(MUTE_KEY) === '1'; } catch { return false; }
};

/** รอยอุ้งเท้าตามเมาส์ รอยกระจายตอนคลิก และเสียงคลิก: ชั้น canvas ไม่รับการคลิก */
export function PointerEffects() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const dark = window.matchMedia('(prefers-color-scheme: dark)');
    const particles: Particle[] = [];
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
      // หยุด loop เมื่อไม่มี particle เหลือ จะได้ไม่กิน CPU ตอนเมาส์นิ่ง
      raf = particles.length ? requestAnimationFrame(frame) : 0;
    };

    const startLoop = () => {
      if (raf) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };

    const add = (p: Particle) => {
      if (particles.length >= MAX_PARTICLES) particles.shift();
      particles.push(p);
    };

    const pickColor = () => {
      const colors = dark.matches ? DARK : LIGHT;
      return colors[Math.floor(Math.random() * colors.length)];
    };

    const spawn = (x: number, y: number) => {
      add({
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

    const burst = (x: number, y: number) => {
      for (let i = 0; i < BURST_COUNT; i++) {
        const angle = (i / BURST_COUNT) * Math.PI * 2 + rand(-0.3, 0.3);
        const speed = rand(90, 170);
        add({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          age: 0,
          life: rand(0.45, 0.7),
          size: rand(7, 12),
          rot: rand(-0.5, 0.5),
          spin: rand(-1.5, 1.5),
          color: pickColor(),
        });
      }
      startLoop();
    };

    // ใช้ click (ไม่ใช่ pointerdown) เพื่อให้ Safari ยอมเล่นเสียง และฟังที่ window เพื่อให้ปุ่มปิดเสียงมีผลก่อน
    const onClick = (e: MouseEvent) => {
      if (e.detail === 0) return; // กดด้วยคีย์บอร์ด
      const onMic = (e.target as Element | null)?.closest?.('.mic');
      if (!onMic && !isMuted()) playSfx('click');
      if (!reduced.matches) burst(e.clientX, e.clientY);
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || reduced.matches) return;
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
    return () => {
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('click', onClick);
      cancelAnimationFrame(raf);
    };
  }, []);

  return <canvas ref={ref} className="cursor-particles" aria-hidden="true" />;
}
