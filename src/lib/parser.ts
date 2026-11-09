// แปลงประโยคภาษาไทย (จากเสียงหรือพิมพ์) เป็นคำสั่งสำหรับตารางงาน

export type CommandType = 'add' | 'delete' | 'done' | 'move';
export type SpanKind = 'cmd' | 'date' | 'time' | 'flag';
export interface Span { start: number; end: number; kind: SpanKind }
export interface Command {
  type: CommandType;
  title: string;
  /** YYYY-MM-DD */
  date: string | null;
  /** minutes from midnight */
  start: number | null;
  end: number | null;
  priority: boolean;
  spans: Span[];
  text: string;
}

const TH_DIGITS = '๐๑๒๓๔๕๖๗๘๙';
const NUM = '(?:ยี่สิบ|สิบ|เอ็ด|หนึ่ง|สอง|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า|ศูนย์)+';
const DIGIT: Record<string, number> = { ศูนย์: 0, หนึ่ง: 1, เอ็ด: 1, สอง: 2, สาม: 3, สี่: 4, ห้า: 5, หก: 6, เจ็ด: 7, แปด: 8, เก้า: 9 };
const MONTHS = [
  ['มกราคม', 'ม.ค.'], ['กุมภาพันธ์', 'ก.พ.'], ['มีนาคม', 'มี.ค.'], ['เมษายน', 'เม.ย.'],
  ['พฤษภาคม', 'พ.ค.'], ['มิถุนายน', 'มิ.ย.'], ['กรกฎาคม', 'ก.ค.'], ['สิงหาคม', 'ส.ค.'],
  ['กันยายน', 'ก.ย.'], ['ตุลาคม', 'ต.ค.'], ['พฤศจิกายน', 'พ.ย.'], ['ธันวาคม', 'ธ.ค.'],
];
const reEsc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const MONTH_RE = MONTHS.flat().sort((a, b) => b.length - a.length).map(reEsc).join('|');
const WEEKDAYS: Record<string, number> = { อาทิตย์: 0, จันทร์: 1, อังคาร: 2, พุธ: 3, พฤหัสบดี: 4, พฤหัส: 4, ศุกร์: 5, เสาร์: 6 };
const PRE = '(?:ตอน|เวลา|ช่วง|ถึง|จนถึง|ตั้งแต่|ราว|ประมาณ|-|–)?\\s*';
const MIN = '(?:\\s*(ครึ่ง)|\\s*(\\d{1,2})\\s*นาที)?';

function wordToNum(w: string): number {
  w = w.replace('ยี่สิบ', 'สองสิบ');
  const unit = (s: string) => (s === '' ? 0 : s in DIGIT ? DIGIT[s] : NaN);
  const i = w.indexOf('สิบ');
  if (i < 0) return unit(w);
  const tens = w.slice(0, i);
  return (tens ? unit(tens) : 1) * 10 + unit(w.slice(i + 3));
}

/** เลขไทย → อารบิก, คำบอกจำนวนหน้าหน่วยเวลา → ตัวเลข */
export function normalize(s: string): string {
  s = s.replace(/[๐-๙]/g, (d) => String(TH_DIGITS.indexOf(d)));
  const conv = (m: string, pre: string, w: string) => {
    const n = wordToNum(w);
    return isNaN(n) ? m : pre + n;
  };
  s = s.replace(new RegExp('(วันที่|อีก|ตี|บ่าย)\\s*(' + NUM + ')', 'g'), conv);
  s = s.replace(new RegExp('()(' + NUM + ')(?=\\s*(?:โมง|ทุ่ม|นาฬิกา|นาที|ชั่วโมง|วัน|สัปดาห์|อาทิตย์|เดือน))', 'g'), conv);
  return s.replace(/\s+/g, ' ').trim();
}

const pad = (n: number) => String(n).padStart(2, '0');
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const fromYmd = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const fmtTime = (min: number | null | undefined) =>
  min === null || min === undefined ? '' : `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`;

const mins = (m: RegExpExecArray, a: number, b: number) => (m[a] ? 30 : m[b] ? +m[b] : 0);

interface TimePattern { re: RegExp; h: (m: RegExpExecArray) => [number, number] }
const TIME_PATTERNS: TimePattern[] = ([
  { re: /(\d{1,2})[:.](\d{2})(?:\s*(?:น\.|นาฬิกา))?/, h: (m) => [+m[1], +m[2]] },
  { re: '(\\d{1,2})\\s*นาฬิกา' + MIN, h: (m) => [+m[1], mins(m, 2, 3)] },
  { re: /เที่ยงคืน/, h: () => [0, 0] },
  { re: 'เที่ยง(?:วัน)?' + MIN, h: (m) => [12, mins(m, 1, 2)] },
  { re: 'ตี\\s*(\\d{1,2})' + MIN, h: (m) => [+m[1] % 24, mins(m, 2, 3)] },
  { re: 'บ่าย\\s*(\\d{1,2})?\\s*(?:โมง)?' + MIN, h: (m) => [m[1] ? (+m[1] < 12 ? +m[1] + 12 : +m[1]) : 13, mins(m, 2, 3)] },
  { re: '(\\d{1,2})\\s*ทุ่ม' + MIN, h: (m) => [(+m[1] + 18) % 24, mins(m, 2, 3)] },
  {
    re: '(\\d{1,2})\\s*โมง' + MIN + '(?:\\s*(เช้า|เย็น|ค่ำ))?',
    h: (m) => {
      const n = +m[1];
      let h: number;
      if (m[4] === 'เช้า') h = n % 12;
      else if (m[4]) h = n < 12 ? n + 12 : n;
      else h = n >= 1 && n <= 6 ? n + 12 : n;
      return [h, mins(m, 2, 3)];
    },
  },
] as { re: string | RegExp; h: TimePattern['h'] }[]).map((p) => ({
  re: new RegExp(PRE + (typeof p.re === 'string' ? p.re : p.re.source)),
  h: p.h,
}));

export function parse(raw: string, now: Date = new Date()): Command {
  const text = normalize(raw || '');
  let s = text;
  const spans: Span[] = [];
  const take = (m: RegExpExecArray | RegExpMatchArray, kind: SpanKind) => {
    const index = m.index ?? 0;
    const lead = m[0].length - m[0].trimStart().length;
    const trail = m[0].length - m[0].trimEnd().length;
    if (m[0].trim()) spans.push({ start: index + lead, end: index + m[0].length - trail, kind });
    s = s.slice(0, index) + ' '.repeat(m[0].length) + s.slice(index + m[0].length);
  };
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  // ชนิดคำสั่ง
  let type: CommandType = 'add';
  let m: RegExpExecArray | null;
  if ((m = /^(?:ช่วย|กรุณา)?\s*(?:ลบ|ยกเลิก)(?:งาน|นัด|รายการ)?\s*/.exec(s))) { type = 'delete'; take(m, 'cmd'); }
  else if ((m = /^(?:ช่วย|กรุณา)?\s*(?:เลื่อน|ย้าย)(?:งาน|นัด|รายการ)?\s*/.exec(s))) { type = 'move'; take(m, 'cmd'); }
  else if ((m = /\s*(?:เสร็จแล้ว|เสร็จ)\s*/.exec(s))) {
    type = 'done';
    take(m, 'cmd');
    if ((m = /^(?:ติ๊ก|เช็ค)?\s*(?:งาน|รายการ)\s*/.exec(s))) take(m, 'cmd');
  }

  let date: string | null = null;
  let start: number | null = null;
  let end: number | null = null;
  let duration: number | null = null;
  let hint: number | null = null;

  // อีก N ชั่วโมง/นาที → เวลาเริ่มนับจากตอนนี้
  if ((m = /(?:ใน)?อีก\s*(\d{1,3})\s*(นาที|ชั่วโมง)(\s*ครึ่ง)?/.exec(s))) {
    const add = m[2] === 'นาที' ? +m[1] : +m[1] * 60 + (m[3] ? 30 : 0);
    const t = new Date(now.getTime() + add * 60000);
    const rounded = Math.ceil((t.getHours() * 60 + t.getMinutes()) / 5) * 5;
    date = ymd(t);
    start = rounded % 1440;
    take(m, 'time');
  }

  // วันที่
  if (!date && (m = /(?:ภายใน|ใน)?\s*(วันนี้|คืนนี้|เย็นนี้|เช้านี้|บ่ายนี้|พรุ่งนี้|มะรืนนี้|มะรืน)/.exec(s))) {
    const w = m[1];
    date = ymd(addDays(today, w === 'พรุ่งนี้' ? 1 : w.startsWith('มะรืน') ? 2 : 0));
    hint = ({ คืนนี้: 19 * 60, เย็นนี้: 17 * 60, เช้านี้: 9 * 60, บ่ายนี้: 13 * 60 } as Record<string, number>)[w] ?? null;
    take(m, 'date');
  }
  if (!date && (m = /อีก\s*(\d{1,3})\s*วัน/.exec(s))) {
    date = ymd(addDays(today, +m[1]));
    take(m, 'date');
  }
  if (!date) {
    const re = /(?:ภายใน|ใน)?\s*(วัน)?(จันทร์|อังคาร|พุธ|พฤหัสบดี|พฤหัส|ศุกร์|เสาร์|อาทิตย์)(?:\s*(หน้า|นี้|ที่จะถึง))?/g;
    for (const w of s.matchAll(re)) {
      if (w[2] === 'อาทิตย์' && !w[1]) continue; // "อาทิตย์หน้า" = สัปดาห์หน้า
      const dow = WEEKDAYS[w[2]];
      let diff = (dow - today.getDay() + 7) % 7;
      if (w[3] === 'หน้า') diff = 7 - ((today.getDay() + 6) % 7) + ((dow + 6) % 7);
      else if (diff === 0 && w[3] !== 'นี้') diff = 7;
      date = ymd(addDays(today, diff));
      take(w, 'date');
      break;
    }
  }
  if (!date) {
    const re = new RegExp('(?:วันที่\\s*(\\d{1,2})|(\\d{1,2})(?=\\s*(?:' + MONTH_RE + ')))(?:\\s*(' + MONTH_RE + '|เดือนหน้า|เดือนนี้))?(?:\\s*(?:ปี|พ\\.ศ\\.)?\\s*(\\d{4}))?');
    if ((m = re.exec(s))) {
      const day = +(m[1] || m[2]);
      let month = today.getMonth();
      const mon = m[3];
      if (mon === 'เดือนหน้า') month += 1;
      else if (mon && mon !== 'เดือนนี้') month = MONTHS.findIndex((pair) => pair.includes(mon));
      let year = m[4] ? +m[4] : today.getFullYear();
      if (year > 2400) year -= 543;
      let d = new Date(year, month, day);
      if (!m[4] && d < today) d = mon ? new Date(year + 1, month, day) : new Date(year, month + 1, day);
      date = ymd(d);
      take(m, 'date');
    }
  }
  if (!date && (m = /(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/.exec(s))) {
    let year = m[3] ? +m[3] : today.getFullYear();
    if (year < 100) year += year > 50 ? 2500 - 543 : 2000;
    if (year > 2400) year -= 543;
    let d = new Date(year, +m[2] - 1, +m[1]);
    if (!m[3] && d < today) d = new Date(year + 1, +m[2] - 1, +m[1]);
    date = ymd(d);
    take(m, 'date');
  }
  if (!date && (m = /(?:สัปดาห์|อาทิตย์)หน้า/.exec(s))) {
    date = ymd(addDays(today, 7));
    take(m, 'date');
  }

  // ระยะเวลา
  if ((m = /(?:เป็นเวลา|นาน|ใช้เวลา)?\s*(?:(\d{1,2})\s*ชั่วโมง(\s*ครึ่ง)?|ครึ่ง\s*ชั่วโมง)/.exec(s))) {
    duration = m[1] ? +m[1] * 60 + (m[2] ? 30 : 0) : 30;
    take(m, 'time');
  } else if ((m = /(?:เป็นเวลา|นาน|ใช้เวลา)\s*(\d{1,3})\s*นาที/.exec(s))) {
    duration = +m[1];
    take(m, 'time');
  }

  // เวลาเริ่ม / เวลาสิ้นสุด (หาคำที่อยู่ซ้ายสุดก่อน)
  const findTime = (): number | null => {
    let best: { m: RegExpExecArray; p: TimePattern } | null = null;
    for (const p of TIME_PATTERNS) {
      const r = p.re.exec(s);
      if (!r) continue;
      if (!best || r.index < best.m.index || (r.index === best.m.index && r[0].length > best.m[0].length)) best = { m: r, p };
    }
    if (!best) return null;
    const [h, mm] = best.p.h(best.m);
    if (h > 23 || mm > 59) return null;
    take(best.m, 'time');
    return h * 60 + mm;
  };
  if (start === null) {
    start = findTime();
    if (start !== null) {
      const e = findTime();
      if (e !== null) end = e <= start && e + 720 > start ? e + 720 : e;
    }
  }
  if (start === null && (m = /(?:ตอน|ช่วง)\s*(เช้า|สาย|เย็น|ค่ำ|กลางคืน)|(เช้า|เย็น|ค่ำ)/.exec(s))) {
    start = ({ เช้า: 540, สาย: 600, เย็น: 1020, ค่ำ: 1140, กลางคืน: 1200 } as Record<string, number>)[m[1] || m[2]];
    take(m, 'time');
  }
  if (start === null && hint !== null) start = hint;
  if (start !== null && end === null && duration) end = start + duration;
  if (end !== null && end > 1440) end = 1440;

  // ความสำคัญ
  let priority = false;
  if ((m = /\s*(?:ด่วน(?:มาก)?|สำคัญ(?:มาก)?)\s*/.exec(s))) { priority = true; take(m, 'flag'); }

  // ชื่องาน = ส่วนที่เหลือ
  let title = s.replace(/\s+/g, ' ').trim();
  const strip = (re: RegExp) => { title = title.replace(re, '').trim(); };
  strip(/^(?:ช่วย|กรุณา)?\s*(?:เพิ่ม|ใส่|จด|บันทึก|สร้าง)(?:งาน|รายการ)?\s*/);
  strip(/^เตือน(?:ฉัน|ผม|หนู|เรา)?(?:ให้)?\s*/);
  strip(/^(?:ฉัน|ผม|หนู|เรา)?\s*(?:มี|ต้อง)(?=\S)/);
  if (type === 'move') strip(/\s*ไป(?:เป็น|ที่|ยัง)?$/);
  for (let prev = ''; prev !== title;) {
    prev = title;
    strip(/\s*(?:ครับ|ค่ะ|คะ|นะ|จ้า|จ้ะ|หน่อย|ด้วย|ให้|ไว้|(?:ลง|ใน|ใส่)(?:ตาราง(?:งาน)?|ปฏิทิน))$/);
    strip(/^(?:ตอน|เวลา|ช่วง|ที่|และ)\s+/);
    strip(/\s+(?:ที่|และ)$/);
    strip(/\s*(?:ตอน|เวลา|ช่วง)$/);
  }
  if (type !== 'add') strip(/^(?:งาน|นัด|รายการ)(?=\S)/);

  return { type, title, date, start, end, priority, spans: spans.sort((a, b) => a.start - b.start), text };
}
