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

/** เสียงลมวู่บ: noise ผ่าน bandpass ที่ไล่ความถี่ขึ้น ยาวเท่าช่วงม่านคลุมจอ */
function whoosh(dur: number) {
  const ac = audio();
  if (!ac) return;
  const t0 = ac.currentTime + 0.01;
  const len = Math.ceil(ac.sampleRate * dur);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource();
  src.buffer = buf;
  const band = ac.createBiquadFilter();
  band.type = 'bandpass';
  band.Q.value = 1.4;
  band.frequency.setValueAtTime(320, t0);
  band.frequency.exponentialRampToValueAtTime(2600, t0 + dur * 0.85);
  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(0.22, t0 + dur * 0.6);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(band).connect(gain).connect(ac.destination);
  src.start(t0);
  src.stop(t0 + dur + 0.02);
}

/** เสียงแมวร้อง "เมี้ยว": คลื่น sawtooth ไล่ระดับเสียงขึ้นแล้วลง (มี-ยาว) ผ่าน bandpass ที่เลื่อนตาม
 *  สระ อี → อา → โอ และสั่นเสียงนิด ๆ แบบแมวจริง สุ่มระดับเสียงและความยาวทุกครั้ง จะได้ไม่ซ้ำกัน */
function meow() {
  const ac = audio();
  if (!ac) return;
  const t0 = ac.currentTime + 0.01;
  const dur = 0.5 + Math.random() * 0.18;
  const base = 560 + Math.random() * 160;

  const osc = ac.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(base * 0.85, t0);
  osc.frequency.linearRampToValueAtTime(base * 1.4, t0 + dur * 0.32);
  osc.frequency.exponentialRampToValueAtTime(base * 0.78, t0 + dur);

  // สั่นเสียงเบา ๆ
  const lfo = ac.createOscillator();
  const lfoGain = ac.createGain();
  lfo.frequency.value = 7.5;
  lfoGain.gain.value = base * 0.025;
  lfo.connect(lfoGain).connect(osc.frequency);

  // สระของคำว่า เมี้ยว: เสียงอี (formant สูง) → อา → โอ (formant ต่ำ)
  const vowel = ac.createBiquadFilter();
  vowel.type = 'bandpass';
  vowel.Q.value = 3.5;
  vowel.frequency.setValueAtTime(2200, t0);
  vowel.frequency.linearRampToValueAtTime(1500, t0 + dur * 0.4);
  vowel.frequency.exponentialRampToValueAtTime(800, t0 + dur);
  const body = ac.createBiquadFilter();
  body.type = 'lowpass';
  body.frequency.value = 1400;
  const bodyGain = ac.createGain();
  bodyGain.gain.value = 0.35;

  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(0.2, t0 + 0.05);
  gain.gain.setValueAtTime(0.2, t0 + dur * 0.55);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

  osc.connect(vowel).connect(gain);
  osc.connect(body).connect(bodyGain).connect(gain);
  gain.connect(ac.destination);
  osc.start(t0);
  lfo.start(t0);
  osc.stop(t0 + dur + 0.02);
  lfo.stop(t0 + dur + 0.02);
}

export type Sfx = 'success' | 'error' | 'listen' | 'info' | 'click' | 'wipe' | 'reveal' | 'done' | 'star' | 'cheer' | 'meow';

/** ค่าปิดเสียงของแอปใน localStorage: ปิดทุกเสียง (คลิก เอฟเฟกต์ และเสียงพูดของ Muki) */
export const MUTE_KEY = 'voice-planner.muted';
/** ปิดเฉพาะเสียงพูดของ Muki ('1') เสียงคลิกและเอฟเฟกต์ยังดังตามปกติ */
export const MUKI_VOICE_OFF_KEY = 'voice-planner.mukiVoiceOff';

export const isMuted = () => {
  try { return localStorage.getItem(MUTE_KEY) === '1'; } catch { return false; }
};

const CLICK_PITCHES = [880, 988, 1175];

/** เวลาที่เสียงของ component (ทุกเสียงยกเว้นคลิก) ดังล่าสุด */
let lastOwnSfx = -Infinity;

/** มีเสียงของ component เพิ่งดังไปหรือยัง: เสียงคลิกรวมจะได้ไม่ดังซ้อน
 *  (ตัวฟังคลิกอยู่ที่ window จึงทำงานหลัง handler ของปุ่มในคลิกเดียวกันเสมอ) */
export const ownSfxJustPlayed = (ms = 80) => performance.now() - lastOwnSfx < ms;

export function playSfx(kind: Sfx) {
  if (kind !== 'click') lastOwnSfx = performance.now();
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
    case 'wipe': // วู่บ ตอนม่านคลุมจอ
      return whoosh(0.5);
    case 'reveal': // กริ๊ง เบา ๆ สองโน้ตตอนเปิดหน้าใหม่
      return play([
        { freq: 1318.5, at: 0, dur: 0.18, vol: 0.08 },
        { freq: 1760, at: 0.07, dur: 0.28, vol: 0.07 },
      ]);
    case 'done': // ติ๊ง-ติ๊ง สั้น ๆ ตอนติ๊กงานเสร็จ
      return play([
        { freq: 1046.5, at: 0, dur: 0.08, vol: 0.12 },
        { freq: 1568, at: 0.06, dur: 0.16, vol: 0.11 },
      ]);
    case 'star': // วิ้ง ไล่ขึ้นตอนติดดาว
      return play([
        { freq: 1175, to: 1760, at: 0, dur: 0.12, vol: 0.09 },
        { freq: 2349, at: 0.08, dur: 0.18, vol: 0.05 },
      ]);
    case 'cheer': // ทำครบทุกงาน: โด-มี-ซอล-โด แล้วประกายปิดท้าย
      return play([
        { freq: 1046.5, at: 0, dur: 0.12, vol: 0.13 },
        { freq: 1318.5, at: 0.09, dur: 0.12, vol: 0.13 },
        { freq: 1568, at: 0.18, dur: 0.12, vol: 0.13 },
        { freq: 2093, at: 0.27, dur: 0.35, vol: 0.12 },
        { freq: 2637, at: 0.36, dur: 0.3, vol: 0.05 },
      ]);
    case 'meow':
      return meow();
    case 'info':
      return play([{ freq: 880, at: 0, dur: 0.15, vol: 0.14 }]);
  }
}
