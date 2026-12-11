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
