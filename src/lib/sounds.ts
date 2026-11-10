// เสียงเอฟเฟกต์น่ารัก ๆ สร้างด้วย Web Audio (ไม่ต้องใช้ไฟล์เสียง)

let ctx: AudioContext | null = null;
const audio = () => {
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
};

interface Note { freq: number; at: number; dur: number; to?: number; type?: OscillatorType; vol?: number }

function play(notes: Note[]) {
  const ac = audio();
  if (!ac) return;
  const t0 = ac.currentTime + 0.01;
  for (const n of notes) {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = n.type ?? 'sine';
    osc.frequency.setValueAtTime(n.freq, t0 + n.at);
    if (n.to) osc.frequency.exponentialRampToValueAtTime(n.to, t0 + n.at + n.dur);
    const v = n.vol ?? 0.18;
    gain.gain.setValueAtTime(0, t0 + n.at);
    gain.gain.linearRampToValueAtTime(v, t0 + n.at + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + n.at + n.dur);
    osc.connect(gain).connect(ac.destination);
    osc.start(t0 + n.at);
    osc.stop(t0 + n.at + n.dur + 0.02);
  }
}

export type Sfx = 'success' | 'error' | 'listen' | 'info' | 'click';

/** ค่าปิดเสียงของแอปใน localStorage */
export const MUTE_KEY = 'voice-planner.muted';

const CLICK_PITCHES = [880, 988, 1175];

export function playSfx(kind: Sfx) {
  switch (kind) {
    case 'success': // ติ๊ง-ติ๊ง-ติ๊ง ไล่ขึ้น
      return play([
        { freq: 1046.5, at: 0, dur: 0.12 },
        { freq: 1318.5, at: 0.09, dur: 0.12 },
        { freq: 1568, at: 0.18, dur: 0.22 },
      ]);
    case 'error': // บู้-อุ๊บ ไล่ลง
      return play([
        { freq: 520, to: 380, at: 0, dur: 0.16, type: 'triangle', vol: 0.2 },
        { freq: 400, to: 260, at: 0.15, dur: 0.22, type: 'triangle', vol: 0.2 },
      ]);
    case 'listen': // ป๊อบ
      return play([{ freq: 600, to: 1200, at: 0, dur: 0.09, vol: 0.15 }]);
    case 'click': { // ป๊อบสั้น ๆ สุ่มระดับเสียงเล็กน้อย
      const freq = CLICK_PITCHES[Math.floor(Math.random() * CLICK_PITCHES.length)];
      return play([
        { freq, to: freq * 1.35, at: 0, dur: 0.07, vol: 0.1 },
        { freq: freq * 1.5, at: 0.05, dur: 0.08, vol: 0.06 },
      ]);
    }
    case 'info':
      return play([{ freq: 880, at: 0, dur: 0.15, vol: 0.14 }]);
  }
}
