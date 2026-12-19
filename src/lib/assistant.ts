import { fmtTime } from './parser';
import { todayYmd, type Task } from './tasks';
import type { Project } from './projects';

/** ผู้ช่วย AI (Gemini / Claude ตามที่ตั้งใน server/.env) ผ่าน server/assistant.py — npm run ai */

/** ข้อความสำหรับอ่านออกเสียง: คำตอบที่เป็นรายการ ("• " ทีละบรรทัด) ตัดสัญลักษณ์ข้อออก แล้วต่อเป็นประโยคเดียว */
export function toSpoken(reply: string): string {
  return reply
    .split('\n')
    .map((line) => line.replace(/^\s*(?:[•\-*]|\d+[.)])\s+/, '').trim())
    .filter(Boolean)
    .join(' ');
}

export interface ChatTurn { role: 'user' | 'assistant'; text: string }

export interface AssistantChange { kind: 'add' | 'update' | 'delete' | 'add_project' | 'update_project'; id: string; title: string }

export interface AssistantResult { reply: string; tasks: Task[]; projects: Project[]; changes: AssistantChange[] }

export type AiStatus = 'checking' | 'ready' | 'no-key' | 'offline';

let modelName = '';

/** ชื่อโมเดลที่เซิร์ฟเวอร์ใช้อยู่ (จาก checkAssistant) เช่น "gemini-3.5-flash-lite" ว่างถ้ายังไม่รู้ */
export const assistantModel = () => modelName;

/** ชื่อโมเดลแบบอ่านง่ายสำหรับแสดงในหน้าเว็บ
 *  "gemini-3.5-flash-lite" → "Gemini 3.5 Flash Lite", "claude-opus-5-5" → "Claude Opus 5.5",
 *  "google/gemini-3.5-flash-lite:free" → "Gemini 3.5 Flash Lite", "gpt-5-mini" → "GPT 5 Mini" */
export function modelLabel(id: string): string {
  const name = id.trim().split('/').pop()!.replace(/:[\w-]+$/, '');
  if (!name || name === 'default') return '';
  if (/\s/.test(name)) return name; // ชื่อที่อ่านง่ายอยู่แล้ว เช่น "Claude Code"
  const words: string[] = [];
  for (const part of name.split(/[-_]/)) {
    if (/^\d{8}$/.test(part)) continue; // วันที่ท้ายชื่อรุ่น เช่น 20250929
    const prev = words[words.length - 1];
    if (/^\d+$/.test(part) && prev && /^\d+$/.test(prev)) words[words.length - 1] = `${prev}.${part}`; // 5-5 → 5.5
    else if (/^(gpt|glm|oss)$/i.test(part)) words.push(part.toUpperCase());
    else words.push(part.charAt(0).toUpperCase() + part.slice(1));
  }
  return words.join(' ');
}

export async function checkAssistant(): Promise<AiStatus> {
  try {
    const res = await fetch('/api/assistant/health');
    if (!res.ok) return 'offline';
    const body = (await res.json()) as { configured?: boolean; backend?: string; model?: string };
    // โหมด cli ไม่รู้ชื่อโมเดลจริง (ได้ "default") จึงเรียกว่า Claude Code
    modelName = body.backend === 'cli' ? 'Claude Code' : body.model ?? '';
    return body.configured ? 'ready' : 'no-key';
  } catch {
    return 'offline';
  }
}

export class AssistantError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function askAssistant(message: string, history: ChatTurn[], tasks: Task[], projects: Project[]): Promise<AssistantResult> {
  const now = new Date();
  let res: Response;
  try {
    res = await fetch('/api/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message,
        history: history.slice(-12),
        tasks,
        projects,
        today: todayYmd(),
        now: fmtTime(now.getHours() * 60 + now.getMinutes()),
      }),
    });
  } catch {
    throw new AssistantError('เชื่อมต่อเซิร์ฟเวอร์ผู้ช่วยไม่ได้', 0);
  }
  if (!res.ok) {
    let detail = `ผู้ช่วยตอบกลับผิดพลาด (${res.status})`;
    try { detail = ((await res.json()) as { detail?: string }).detail ?? detail; } catch { /* ignore */ }
    throw new AssistantError(detail, res.status);
  }
  const body = (await res.json()) as AssistantResult;
  // เซิร์ฟเวอร์ส่ง null กลับมาในช่องที่ไม่มีค่า — ล้างทิ้งให้ตรงกับชนิด Task / Project
  body.tasks = body.tasks.map(({ sample, projectId, due, category, ...t }) => ({
    ...t, ...(sample ? { sample } : {}), ...(projectId ? { projectId } : {}), ...(due ? { due } : {}),
    ...(category ? { category } : {}),
  }));
  body.projects = body.projects.map(({ note, ...p }) => (note ? { ...p, note } : p));
  return body;
}
