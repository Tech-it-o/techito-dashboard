"""AI assistant server for Muki (Claude, via the Anthropic API).

The browser owns the task list (localStorage). Each request sends the current tasks and the
chat so far; Claude answers in Thai and may call tools to add / update / delete tasks. The tools
run here against a copy of the list, and the response returns the reply plus the new list.

Run:   uv run uvicorn assistant:app --host 127.0.0.1 --port 8766
Needs: ANTHROPIC_API_KEY (or ANTHROPIC_AUTH_TOKEN) in the environment.
"""

from __future__ import annotations

import json
import os
import re
import secrets
from datetime import date
from typing import Any, Literal

import anthropic
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

MODEL = os.environ.get("ASSISTANT_MODEL", "claude-opus-5-5")
EFFORT = os.environ.get("ASSISTANT_EFFORT", "low")  # chat: keep replies quick
MAX_TOOL_ROUNDS = 8

app = FastAPI(title="voice-planner assistant")
client = anthropic.Anthropic(timeout=90.0)

THAI_DAYS = ["จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์", "อาทิตย์"]

# Stable system prompt (no dates or task data here, so it stays cacheable).
SYSTEM = """คุณคือ "Muki" (อ่านว่า มุกิ) ผู้ช่วยจัดตารางงานส่วนตัวในแอพ Muki ผู้ใช้คุยกับคุณด้วยเสียงหรือพิมพ์เป็นภาษาไทย

สิ่งที่คุณทำได้:
- เพิ่ม แก้ไข เลื่อน ทำเครื่องหมายเสร็จ และลบงาน โดยเรียกเครื่องมือ add_task / update_task / delete_task
- งานมี date คือวันที่ลงตาราง และ due คือเดดไลน์ (วันกำหนดส่ง) ถ้าผู้ใช้บอกกำหนดส่ง ให้ใส่ due แยกจาก date
- ผู้ใช้มี "วิชา" (subject) และ "โปรเจกต์" (project) งานแต่ละชิ้นผูกกับวิชาหรือโปรเจกต์ได้ผ่าน project_id สร้างรายการใหม่ด้วย add_project
- สรุปภาพรวม เช่น วิชาไหนใกล้สอบ โปรเจกต์ไหนคืบหน้าเท่าไหร่ งานไหนค้าง
- ตอบคำถามเกี่ยวกับตาราง เช่น วันไหนว่าง พรุ่งนี้มีอะไร งานไหนด่วน ช่วยวางแผนวันหรือสัปดาห์
- ช่วยคิด แบ่งงานใหญ่เป็นขั้นตอน แล้วลงตารางให้เมื่อผู้ใช้ต้องการ

วิธีทำงาน:
- ในข้อความล่าสุดของผู้ใช้จะมีวันนี้ รายการวิชา/โปรเจกต์ และรายการงานปัจจุบัน (JSON) ใช้ id จากรายการนั้นเมื่อแก้หรือลบงาน
- ถ้างานที่เพิ่มเกี่ยวกับวิชาหรือโปรเจกต์ที่มีอยู่ (เช่น "การบ้านฟิสิกส์" และมีวิชาฟิสิกส์) ให้ใส่ project_id ของรายการนั้น
- ถ้าผู้ใช้พูดถึงวิชาหรือโปรเจกต์ที่ยังไม่มี ให้สร้างด้วย add_project ก่อน แล้วค่อยเพิ่มงานโดยใช้ id ที่ได้กลับมา
- แปลงวันและเวลาแบบไทยให้ถูกต้อง: "บ่ายสามโมง" = 15:00, "หกโมงเย็น" = 18:00, "หนึ่งทุ่ม" = 19:00, "ตีห้า" = 05:00, "เที่ยง" = 12:00
- ถ้าผู้ใช้ไม่บอกวัน ให้ถือว่าเป็นวันนี้ ถ้าไม่บอกเวลา ให้เป็นงานทั้งวัน
- ถ้าคำขอกำกวมจนเดาไม่ได้ (เช่น มีงานชื่อคล้ายกันหลายงาน) ให้ถามกลับสั้น ๆ แทนการเดา
- ห้ามลบหรือแก้งานที่ผู้ใช้ไม่ได้พูดถึง

สไตล์คำตอบ:
- ถ้าต้องพูดชื่อตัวเอง ให้เขียนว่า "มุกิ" เพื่อให้เสียงอ่านถูก
- คำตอบจะถูกอ่านออกเสียง จึงตอบสั้น เป็นกันเอง 1-3 ประโยค ลงท้ายด้วย "ค่ะ/นะคะ" ได้
- ไม่ใช้ markdown ไม่ใช้หัวข้อหรือตัวหนา ถ้าต้องไล่รายการ ให้พูดเป็นประโยคต่อกัน
- อ่านเวลาเป็นแบบพูด เช่น "บ่ายสามโมง" หรือ "15 นาฬิกา" ไม่ต้องเขียน "15:00 น."
"""

_TIME = {"type": ["string", "null"], "description": "เวลาแบบ 24 ชั่วโมง HH:MM หรือ null"}
_PROJECT = {"type": ["string", "null"], "description": "id ของวิชา/โปรเจกต์ที่งานนี้อยู่ หรือ null ถ้าไม่ผูก"}
_DUE = {"type": ["string", "null"], "description": "เดดไลน์ (วันกำหนดส่ง) YYYY-MM-DD หรือ null ถ้าไม่มี"}
COLORS = ["violet", "rose", "teal", "amber", "blue", "green"]
TOOLS: list[dict[str, Any]] = [
    {
        "name": "add_task",
        "description": "เพิ่มงานใหม่ลงตาราง",
        "input_schema": {
            "type": "object",
            "properties": {
                "title": {"type": "string", "description": "ชื่องานสั้น ๆ ไม่ต้องใส่วันหรือเวลา"},
                "date": {"type": "string", "description": "วันที่ YYYY-MM-DD"},
                "start": _TIME,
                "end": _TIME,
                "priority": {"type": "boolean", "description": "true ถ้าผู้ใช้บอกว่าด่วนหรือสำคัญ"},
                "project_id": _PROJECT,
                "due": _DUE,
            },
            "required": ["title", "date"],
        },
    },
    {
        "name": "update_task",
        "description": "แก้ไขงานที่มีอยู่: เปลี่ยนชื่อ เลื่อนวัน/เวลา ตั้งหรือเลื่อนเดดไลน์ ทำเครื่องหมายเสร็จ หรือเปลี่ยนความด่วน ใส่เฉพาะช่องที่ต้องการเปลี่ยน (due เป็น null คือลบเดดไลน์)",
        "input_schema": {
            "type": "object",
            "properties": {
                "id": {"type": "string"},
                "title": {"type": "string"},
                "date": {"type": "string", "description": "วันที่ใหม่ YYYY-MM-DD"},
                "start": _TIME,
                "end": _TIME,
                "done": {"type": "boolean"},
                "priority": {"type": "boolean"},
                "project_id": _PROJECT,
                "due": _DUE,
            },
            "required": ["id"],
        },
    },
    {
        "name": "add_project",
        "description": "สร้างวิชาเรียน (subject) หรือโปรเจกต์ (project) ใหม่ คืนค่า id ไว้ใช้ผูกงาน",
        "input_schema": {
            "type": "object",
            "properties": {
                "name": {"type": "string", "description": "ชื่อวิชาหรือโปรเจกต์"},
                "kind": {"type": "string", "enum": ["subject", "project"]},
                "due": {"type": ["string", "null"], "description": "วันสอบหรือกำหนดเสร็จ YYYY-MM-DD หรือ null"},
                "note": {"type": "string", "description": "โน้ตสั้น ๆ ถ้ามี"},
            },
            "required": ["name", "kind"],
        },
    },
    {
        "name": "delete_task",
        "description": "ลบงานออกจากตาราง",
        "input_schema": {
            "type": "object",
            "properties": {"id": {"type": "string"}},
            "required": ["id"],
        },
    },
]


# ---------- request / response ----------
class Task(BaseModel):
    id: str
    title: str
    date: str
    start: int | None = None  # minutes after midnight
    end: int | None = None
    priority: bool = False
    done: bool = False
    sample: bool | None = None
    projectId: str | None = None
    due: str | None = None  # เดดไลน์ YYYY-MM-DD


class Project(BaseModel):
    id: str
    name: str
    kind: Literal["subject", "project"]
    color: str = "violet"
    due: str | None = None
    note: str | None = None


class Turn(BaseModel):
    role: Literal["user", "assistant"]
    text: str = Field(max_length=4000)


class AssistantRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    history: list[Turn] = Field(default_factory=list, max_length=30)
    tasks: list[Task] = Field(default_factory=list, max_length=2000)
    projects: list[Project] = Field(default_factory=list, max_length=200)
    today: str  # YYYY-MM-DD in the user's timezone
    now: str | None = None  # HH:MM


class Change(BaseModel):
    kind: Literal["add", "update", "delete", "add_project"]
    id: str
    title: str


class AssistantResponse(BaseModel):
    reply: str
    tasks: list[Task]
    projects: list[Project]
    changes: list[Change]


# ---------- tools ----------
class ToolError(Exception):
    pass


def _parse_date(v: Any) -> str:
    try:
        return date.fromisoformat(str(v)).isoformat()
    except ValueError as e:
        raise ToolError(f"date ต้องเป็น YYYY-MM-DD แต่ได้ {v!r}") from e


def _parse_time(v: Any) -> int | None:
    if v is None or v == "":
        return None
    m = re.fullmatch(r"(\d{1,2}):(\d{2})", str(v).strip())
    if not m or int(m[1]) > 23 or int(m[2]) > 59:
        raise ToolError(f"เวลาต้องเป็น HH:MM แต่ได้ {v!r}")
    return int(m[1]) * 60 + int(m[2])


def _fmt_time(m: int | None) -> str | None:
    return None if m is None else f"{m // 60:02d}:{m % 60:02d}"


def _task_view(t: Task) -> dict[str, Any]:
    d = date.fromisoformat(t.date)
    return {
        "id": t.id, "title": t.title, "date": t.date, "weekday": THAI_DAYS[d.weekday()],
        "start": _fmt_time(t.start), "end": _fmt_time(t.end), "priority": t.priority, "done": t.done,
        "project_id": t.projectId, "due": t.due,
    }


def _project_view(p: Project, tasks: list[Task]) -> dict[str, Any]:
    mine = [t for t in tasks if t.projectId == p.id]
    return {
        "id": p.id, "name": p.name, "kind": p.kind, "due": p.due, "note": p.note,
        "tasks_done": sum(t.done for t in mine), "tasks_total": len(mine),
    }


def _parse_project(v: Any, projects: list[Project]) -> str | None:
    if v is None or v == "":
        return None
    if not any(p.id == v for p in projects):
        raise ToolError(f"ไม่พบวิชา/โปรเจกต์ id {v!r}")
    return str(v)


def run_tool(name: str, args: dict[str, Any], tasks: list[Task], projects: list[Project], changes: list[Change]) -> str:
    by_id = {t.id: t for t in tasks}
    if name == "add_project":
        pname = str(args.get("name", "")).strip()
        if not pname:
            raise ToolError("ต้องมี name")
        kind = args.get("kind")
        if kind not in ("subject", "project"):
            raise ToolError("kind ต้องเป็น subject หรือ project")
        used = [p.color for p in projects]
        p = Project(
            id=secrets.token_hex(4), name=pname, kind=kind,
            color=min(COLORS, key=used.count),  # least-used colour, like the app does
            due=_parse_date(args["due"]) if args.get("due") else None,
            note=str(args.get("note") or "").strip() or None,
        )
        projects.append(p)
        changes.append(Change(kind="add_project", id=p.id, title=p.name))
        return json.dumps({"ok": True, "project": _project_view(p, tasks)}, ensure_ascii=False)

    if name == "add_task":
        title = str(args.get("title", "")).strip()
        if not title:
            raise ToolError("ต้องมี title")
        t = Task(
            id=secrets.token_hex(4), title=title, date=_parse_date(args.get("date")),
            start=_parse_time(args.get("start")), end=_parse_time(args.get("end")),
            priority=bool(args.get("priority", False)),
            projectId=_parse_project(args.get("project_id"), projects),
            due=_parse_date(args["due"]) if args.get("due") else None,
        )
        if t.start is None:
            t.end = None
        tasks.append(t)
        changes.append(Change(kind="add", id=t.id, title=t.title))
        return json.dumps({"ok": True, "task": _task_view(t)}, ensure_ascii=False)

    t = by_id.get(str(args.get("id", "")))
    if t is None:
        raise ToolError(f"ไม่พบงาน id {args.get('id')!r} ใช้ id จากรายการงานปัจจุบัน")

    if name == "update_task":
        if "title" in args and str(args["title"]).strip():
            t.title = str(args["title"]).strip()
        if "date" in args and args["date"]:
            t.date = _parse_date(args["date"])
        if "start" in args:
            new_start = _parse_time(args["start"])
            if "end" not in args and t.start is not None and t.end is not None and new_start is not None:
                t.end = new_start + (t.end - t.start)  # keep the duration when only the start moves
            t.start = new_start
        if "end" in args:
            t.end = _parse_time(args["end"])
        if t.start is None:
            t.end = None
        if "done" in args:
            t.done = bool(args["done"])
        if "priority" in args:
            t.priority = bool(args["priority"])
        if "project_id" in args:
            t.projectId = _parse_project(args["project_id"], projects)
        if "due" in args:
            t.due = _parse_date(args["due"]) if args["due"] else None
        t.sample = None
        changes.append(Change(kind="update", id=t.id, title=t.title))
        return json.dumps({"ok": True, "task": _task_view(t)}, ensure_ascii=False)

    if name == "delete_task":
        tasks.remove(t)
        changes.append(Change(kind="delete", id=t.id, title=t.title))
        return json.dumps({"ok": True, "deleted": t.title}, ensure_ascii=False)

    raise ToolError(f"ไม่รู้จักเครื่องมือ {name}")


# ---------- endpoints ----------
def _configured() -> bool:
    return bool(os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_AUTH_TOKEN"))


@app.get("/api/assistant/health")
def health() -> dict:
    return {"ok": True, "configured": _configured(), "model": MODEL}


@app.post("/api/assistant")
def chat(req: AssistantRequest) -> AssistantResponse:
    if not _configured():
        raise HTTPException(503, "ยังไม่ได้ตั้งค่า ANTHROPIC_API_KEY")

    today = date.fromisoformat(req.today)
    tasks = [t.model_copy() for t in req.tasks]
    projects = [p.model_copy() for p in req.projects]
    changes: list[Change] = []

    context = (
        f"วันนี้: วัน{THAI_DAYS[today.weekday()]}ที่ {today.isoformat()}"
        + (f" เวลา {req.now}" if req.now else "")
        + "\nวิชาและโปรเจกต์ (JSON):\n"
        + json.dumps([_project_view(p, tasks) for p in projects], ensure_ascii=False)
        + "\nงานปัจจุบัน (JSON):\n"
        + json.dumps([_task_view(t) for t in sorted(tasks, key=lambda t: (t.date, t.start or -1))], ensure_ascii=False)
    )
    messages: list[dict[str, Any]] = [{"role": t.role, "content": t.text} for t in req.history if t.text.strip()]
    while messages and messages[0]["role"] != "user":
        messages.pop(0)
    messages.append({"role": "user", "content": [
        {"type": "text", "text": context},
        {"type": "text", "text": req.message},
    ]})

    try:
        for _ in range(MAX_TOOL_ROUNDS):
            response = client.beta.messages.create(
                model=MODEL,
                max_tokens=16000,
                system=[{"type": "text", "text": SYSTEM, "cache_control": {"type": "ephemeral"}}],
                tools=TOOLS,
                messages=messages,
                output_config={"effort": EFFORT},
                betas=["server-side-fallback-2026-07-01"],
                fallbacks="default",
            )
            if response.stop_reason == "refusal":
                return AssistantResponse(reply="ขอโทษค่ะ เรื่องนี้ช่วยไม่ได้ ลองถามเรื่องตารางงานดูนะคะ", tasks=req.tasks, projects=req.projects, changes=[])

            messages.append({"role": "assistant", "content": response.content})
            if response.stop_reason == "pause_turn":
                continue
            tool_uses = [b for b in response.content if b.type == "tool_use"]
            if response.stop_reason != "tool_use" or not tool_uses:
                reply = "".join(b.text for b in response.content if b.type == "text").strip()
                return AssistantResponse(reply=reply or "เรียบร้อยค่ะ", tasks=tasks, projects=projects, changes=changes)

            results = []
            for tu in tool_uses:
                try:
                    out = run_tool(tu.name, dict(tu.input or {}), tasks, projects, changes)
                    results.append({"type": "tool_result", "tool_use_id": tu.id, "content": out})
                except ToolError as e:
                    results.append({"type": "tool_result", "tool_use_id": tu.id, "content": f"Error: {e}", "is_error": True})
            messages.append({"role": "user", "content": results})
    except anthropic.AuthenticationError as e:
        raise HTTPException(401, "API key ไม่ถูกต้อง ตรวจ ANTHROPIC_API_KEY") from e
    except anthropic.RateLimitError as e:
        raise HTTPException(429, "เรียกใช้ AI ถี่เกินไป รอสักครู่แล้วลองใหม่") from e
    except anthropic.APIStatusError as e:
        raise HTTPException(502, f"AI ตอบกลับผิดพลาด ({e.status_code})") from e
    except anthropic.APIConnectionError as e:
        raise HTTPException(502, "เชื่อมต่อ AI ไม่ได้ ตรวจอินเทอร์เน็ต") from e

    return AssistantResponse(reply="งานนี้ซับซ้อนเกินไป ลองแบ่งเป็นคำสั่งสั้น ๆ นะคะ", tasks=tasks, projects=projects, changes=changes)

