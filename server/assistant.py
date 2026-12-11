"""AI assistant server for Muki (Claude).

The browser owns the task list (localStorage). Each request sends the current tasks and the
chat so far; Claude answers in Thai and may add / update / delete tasks. The changes run here
against a copy of the list, and the response returns the reply plus the new list.

Three backends (ASSISTANT_BACKEND=api|openai|cli; default: api when an Anthropic key is set,
else openai when an OpenAI-compatible key is set, else cli):
- api: Anthropic API tool-use loop. Needs ANTHROPIC_API_KEY (or ANTHROPIC_AUTH_TOKEN).
- openai: any OpenAI-compatible chat completions API (Gemini, OpenAI, OpenRouter, Groq, Ollama).
       Needs OPENAI_API_KEY + OPENAI_BASE_URL, or just GEMINI_API_KEY (uses Google's
       OpenAI-compatible endpoint and gemini-3.5-flash-lite unless ASSISTANT_MODEL is set).
- cli: Claude Code in print mode (`claude -p`), signed in with the user's own claude.ai plan
       (e.g. Pro). For personal use on this machine only: Anthropic does not allow offering
       claude.ai login to other people's apps. Claude replies once with JSON (reply + actions);
       all of Claude Code's built-in tools are turned off.

Run:   uv run uvicorn assistant:app --host 127.0.0.1 --port 8766
"""

from __future__ import annotations

import json
import os
import re
import secrets
import shutil
import subprocess
import tempfile
import threading
import time
from datetime import date
from pathlib import Path
from typing import Any, Literal

import anthropic
import openai
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

import gcal  # ซิงก์ Google Calendar

def _load_env(path: Path) -> None:
    """อ่าน KEY=VALUE จาก server/.env (ไม่ทับค่าที่ตั้งไว้ใน environment แล้ว)"""
    if not path.is_file():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        if value.strip():
            os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


_load_env(Path(__file__).parent / ".env")

GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai/"
OPENAI_KEY = os.environ.get("OPENAI_API_KEY") or os.environ.get("GEMINI_API_KEY")
OPENAI_BASE_URL = os.environ.get("OPENAI_BASE_URL") or (GEMINI_BASE_URL if not os.environ.get("OPENAI_API_KEY") else None)

MODEL = os.environ.get("ASSISTANT_MODEL", "claude-opus-5-5")
OPENAI_MODEL = os.environ.get("ASSISTANT_MODEL") or ("gemini-3.5-flash-lite" if OPENAI_BASE_URL == GEMINI_BASE_URL else "gpt-5-mini")
EFFORT = os.environ.get("ASSISTANT_EFFORT", "low")  # chat: keep replies quick
MAX_TOOL_ROUNDS = 8
CLI_TIMEOUT = 120  # วินาที ต่อหนึ่งข้อความ (claude -p)

app = FastAPI(title="voice-planner assistant")
client = anthropic.Anthropic(timeout=90.0) if (os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_AUTH_TOKEN")) else None
oai_client = openai.OpenAI(api_key=OPENAI_KEY, base_url=OPENAI_BASE_URL, timeout=90.0, max_retries=2) if OPENAI_KEY else None

THAI_DAYS = ["จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์", "อาทิตย์"]

# Stable system prompt (no dates or task data here, so it stays cacheable).
SYSTEM = """คุณคือ "Muki" (อ่านว่า มุกิ) ผู้ช่วยจัดตารางงานส่วนตัวในแอพ Muki ผู้ใช้คุยกับคุณด้วยเสียงหรือพิมพ์เป็นภาษาไทย

สิ่งที่คุณทำได้:
- เพิ่ม แก้ไข เลื่อน ทำเครื่องหมายเสร็จ และลบงาน โดยเรียกเครื่องมือ add_task / update_task / delete_task
- งานมี date คือวันที่ลงตาราง และ due คือเดดไลน์ (วันกำหนดส่ง) ถ้าผู้ใช้บอกกำหนดส่ง ให้ใส่ due แยกจาก date
- งานในวิชามีหมวด category: class (งานในคาบ), homework (การบ้าน), quiz (ควิซ) และวิชาอาจมีหมวดที่ผู้ใช้ตั้งเอง (categories ของวิชานั้น เช่น "Lab") ใส่ให้เมื่อรู้ว่าเป็นหมวดไหน หมวดที่ตั้งเองใช้ได้เฉพาะงานในวิชานั้น และต้องสะกดตรงกับในรายการ
- ผู้ใช้มี "วิชา" (subject) และ "โปรเจกต์" (project) งานแต่ละชิ้นผูกกับวิชาหรือโปรเจกต์ได้ผ่าน project_id สร้างรายการใหม่ด้วย add_project แก้วิชาที่มีอยู่ (ชื่อ วันสอบ โน้ต เพิ่ม/ลบ/เปลี่ยนชื่อ/เปลี่ยนสีหมวดงาน) ด้วย update_project
- เรียกหมวดด้วยชื่อ (name) ใน categories ของวิชานั้นเสมอ เพราะผู้ใช้อาจเปลี่ยนชื่อหมวดพื้นฐานแล้ว
- สรุปภาพรวม เช่น วิชาไหนใกล้สอบ โปรเจกต์ไหนคืบหน้าเท่าไหร่ งานไหนค้าง
- ตอบคำถามเกี่ยวกับตาราง เช่น วันไหนว่าง พรุ่งนี้มีอะไร งานไหนด่วน ช่วยวางแผนวันหรือสัปดาห์
- ช่วยคิด แบ่งงานใหญ่เป็นขั้นตอน แล้วลงตารางให้เมื่อผู้ใช้ต้องการ

วิธีทำงาน:
- ในข้อความล่าสุดของผู้ใช้จะมีวันนี้ รายการวิชา/โปรเจกต์ และรายการงานปัจจุบัน (JSON) ใช้ id จากรายการนั้นเมื่อแก้หรือลบงาน
- ถ้างานที่เพิ่มเกี่ยวกับวิชาหรือโปรเจกต์ที่มีอยู่ (เช่น "การบ้านฟิสิกส์" และมีวิชาฟิสิกส์) ให้ใส่ project_id ของรายการนั้น
- ถ้าผู้ใช้พูดถึงวิชาหรือโปรเจกต์ที่ยังไม่มี ให้สร้างด้วย add_project ก่อน แล้วค่อยเพิ่มงานโดยใช้ id ที่ได้กลับมา
- ถ้าผู้ใช้ขอหมวดงานใหม่ในวิชาที่มีอยู่ (เช่น "เพิ่มหมวดสอบในวิชา DataAlgo") ให้ใช้ update_project กับ add_categories ก่อน แล้วค่อยย้ายงานเข้าหมวดนั้นด้วย update_task
- แปลงวันและเวลาแบบไทยให้ถูกต้อง: "บ่ายสามโมง" = 15:00, "หกโมงเย็น" = 18:00, "หนึ่งทุ่ม" = 19:00, "ตีห้า" = 05:00, "เที่ยง" = 12:00
- ถ้าผู้ใช้ไม่บอกวัน ให้ถือว่าเป็นวันนี้ ถ้าไม่บอกเวลา ให้เป็นงานทั้งวัน
- ถ้าคำขอกำกวมจนเดาไม่ได้ (เช่น มีงานชื่อคล้ายกันหลายงาน) ให้ถามกลับสั้น ๆ แทนการเดา
- ห้ามลบหรือแก้งานที่ผู้ใช้ไม่ได้พูดถึง

สไตล์คำตอบ:
- ถ้าต้องพูดชื่อตัวเอง ให้เขียนว่า "มุกิ" เพื่อให้เสียงอ่านถูก
- คำตอบจะแสดงในแชทและถูกอ่านออกเสียง จึงตอบสั้น เป็นกันเอง
- ตอบคำถามง่าย ๆ หรือยืนยันว่าทำแล้ว: 1-3 ประโยค ไม่ต้องทำเป็นข้อ
- ถ้าต้องไล่หลายอย่าง (งานหลายชิ้น หลายวัน หลายขั้นตอน ตั้งแต่ 2 อย่างขึ้นไป): ขึ้นต้นด้วยประโยคสั้น 1 บรรทัด แล้วขึ้นบรรทัดใหม่ทีละข้อ ขึ้นต้นข้อด้วย "• " เช่น
  พรุ่งนี้มีสองงานเมี้ยว
  • บ่ายสามโมง อ่านหนังสือฟิสิกส์
  • หนึ่งทุ่ม การบ้าน Data&Algorithm ส่งวันศุกร์
- ไม่เกินประมาณ 6 ข้อ ถ้ามีมากกว่านั้นให้เลือกที่สำคัญหรือใกล้ที่สุด แล้วบอกว่ายังมีอีกกี่งาน
- มุกิเป็นแมว: ลงท้ายประโยคด้วย "เมี้ยว" หรือ "นะเมี้ยว" แทน "ค่ะ/คะ/นะคะ" เสมอ เช่น "เพิ่มให้แล้วเมี้ยว" ในรายการไม่ต้องใส่ทุกข้อ
- ไม่ใช้ markdown อื่น (ไม่มีหัวข้อ # ตัวหนา ** หรือตาราง) ใช้ได้แค่บรรทัดใหม่กับ "• "
- อ่านเวลาเป็นแบบพูด เช่น "บ่ายสามโมง" หรือ "15 นาฬิกา" ไม่ต้องเขียน "15:00 น."
"""

# ช่องทางแชทข้อความ (บอท Discord): คำตอบไม่ถูกอ่านออกเสียง จึงจัดเป็นข้อ ๆ ให้อ่านง่ายแทนแบบพูด
# ใส่ไว้ในข้อความของผู้ใช้แทน system prompt เพื่อให้ system prompt เดิม (ที่แคชไว้) ใช้ร่วมกันได้
TEXT_STYLE = """[ช่องทาง: แชทข้อความใน Discord คำตอบนี้ไม่ถูกอ่านออกเสียง ให้ใช้สไตล์นี้แทน "สไตล์คำตอบ" เรื่องความยาวและ markdown]
- ขึ้นต้นด้วยประโยคสั้น 1 บรรทัด แล้วไล่เนื้อหาเป็นข้อ ๆ บรรทัดละเรื่อง ขึ้นต้นข้อด้วย "- "
- ถ้ามีหลายกลุ่ม (เช่น วันนี้ / พรุ่งนี้ / เลยกำหนด / ใกล้เดดไลน์) ให้มีหัวข้อตัวหนาแบบ **วันนี้** แล้วไล่ข้อใต้หัวข้อ
- แต่ละข้อของงาน: เวลา HH:MM (ถ้ามี) ชื่องาน (วิชา) และกำหนดส่งแบบสั้น เช่น "- 15:00 การบ้านฟิสิกส์ (ฟิสิกส์) · ส่ง ศ. 20 พ.ย." ใส่ ⭐ หน้างานสำคัญ
- เขียนวันที่แบบไทยสั้น ๆ เช่น "ศ. 20 พ.ย." ไม่ใช้ YYYY-MM-DD
- ตอบคำถามง่าย ๆ หรือยืนยันว่าทำแล้วได้ใน 1-2 บรรทัด ไม่ต้องทำเป็นข้อ ไม่ต้องไล่ซ้ำว่าเพิ่ม/แก้อะไร (บอทจะแสดงรายการที่เปลี่ยนให้เอง)
- ไม่เกินประมาณ 20 บรรทัด ใช้แค่ตัวหนาและรายการ ไม่ใช้ตาราง ไม่ใช้หัวข้อแบบ #
- ยังลงท้ายด้วย "เมี้ยว" ที่ประโยคเปิดหรือปิด ไม่ต้องใส่ทุกข้อ"""

_TIME = {"type": ["string", "null"], "description": "เวลาแบบ 24 ชั่วโมง HH:MM หรือ null"}
_PROJECT = {"type": ["string", "null"], "description": "id ของวิชา/โปรเจกต์ที่งานนี้อยู่ หรือ null ถ้าไม่ผูก"}
_DUE = {"type": ["string", "null"], "description": "เดดไลน์ (วันกำหนดส่ง) YYYY-MM-DD หรือ null ถ้าไม่มี"}
CATEGORIES = ["class", "homework", "quiz"]
CATEGORY_NAMES = ["งานในคาบ", "การบ้าน", "Quiz", "quiz", "ควิซ"]  # ชื่อที่ใช้ตั้งเป็นหมวดเองไม่ได้ เพราะซ้ำหมวดพื้นฐาน
_CATEGORY = {"type": ["string", "null"], "description": "หมวดงาน: id หรือ name ของหมวดใน categories ของวิชาที่งานอยู่ (หมวดพื้นฐาน class/homework/quiz ใช้ได้เสมอ) หรือ null ถ้าไม่ระบุ"}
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
                "category": _CATEGORY,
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
                "category": _CATEGORY,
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
                "categories": {"type": "array", "items": {"type": "string"}, "description": "หมวดงานที่ตั้งเองเพิ่มจาก งานในคาบ/การบ้าน/ควิซ (ใส่เมื่อผู้ใช้ขอเท่านั้น)"},
            },
            "required": ["name", "kind"],
        },
    },
    {
        "name": "update_project",
        "description": "แก้วิชาหรือโปรเจกต์ที่มีอยู่: เปลี่ยนชื่อ วันสอบ โน้ต หรือเพิ่ม/ลบหมวดงานที่ตั้งเอง ใส่เฉพาะช่องที่จะเปลี่ยน",
        "input_schema": {
            "type": "object",
            "properties": {
                "id": {"type": "string", "description": "id ของวิชาหรือโปรเจกต์จากรายการ"},
                "name": {"type": "string"},
                "due": {"type": ["string", "null"], "description": "วันสอบหรือกำหนดเสร็จ YYYY-MM-DD หรือ null เพื่อลบ"},
                "note": {"type": ["string", "null"]},
                "add_categories": {"type": "array", "items": {"type": "string"}, "description": "หมวดงานใหม่ที่จะเพิ่มในวิชานี้ เช่น [\"สอบ\"]"},
                "remove_categories": {"type": "array", "items": {"type": "string"}, "description": "หมวดที่ตั้งเองที่จะลบออก (งานเดิมในหมวดนั้นไม่ถูกลบ)"},
                "rename_categories": {"type": "object", "additionalProperties": {"type": "string"}, "description": "เปลี่ยนชื่อที่แสดงของหมวด {หมวดเดิม: ชื่อใหม่} ใช้ได้ทุกหมวดรวมหมวดพื้นฐาน งานเดิมไม่ต้องย้าย ใส่ชื่อใหม่ว่างเพื่อกลับเป็นชื่อเดิม"},
                "category_colors": {"type": "object", "additionalProperties": {"type": ["string", "null"]}, "description": "สีของหมวด {หมวด: สี} สี: violet=ม่วง rose=ชมพู teal=เขียวน้ำทะเล amber=เหลือง blue=น้ำเงิน green=เขียว หรือ null = สีตั้งต้น ตอบผู้ใช้ด้วยชื่อสีภาษาไทย"},
            },
            "required": ["id"],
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
    category: str | None = None  # class / homework / quiz หรือหมวดที่ตั้งเองในวิชา (Project.categories)
    color: str | None = None  # สีไฮไลต์ที่ผู้ใช้ตั้งให้งานเอง (งานที่ไม่มีหมวด) violet/rose/teal/amber/blue/green


class Project(BaseModel):
    id: str
    name: str
    kind: Literal["subject", "project"]
    color: str = "violet"
    due: str | None = None
    note: str | None = None
    categories: list[str] | None = None  # หมวดที่ผู้ใช้ตั้งเองในวิชานี้
    # ชื่อ/สีที่ผู้ใช้ปรับของแต่ละหมวด {ค่าหมวด: {"name": ..., "color": ...}} ค่าหมวดในงานไม่เปลี่ยนตาม
    categoryStyle: dict[str, dict[str, Any]] | None = None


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
    channel: Literal["voice", "text"] = "voice"  # text = แชทข้อความ (Discord) ไม่อ่านออกเสียง


class Change(BaseModel):
    kind: Literal["add", "update", "delete", "add_project", "update_project"]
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
        "project_id": t.projectId, "due": t.due, "category": t.category,
    }


def _project_view(p: Project, tasks: list[Task]) -> dict[str, Any]:
    mine = [t for t in tasks if t.projectId == p.id]
    return {
        "id": p.id, "name": p.name, "kind": p.kind, "due": p.due, "note": p.note, "categories": _category_list(p),
        "tasks_done": sum(t.done for t in mine), "tasks_total": len(mine),
    }


BUILTIN_LABEL = {"class": "งานในคาบ", "homework": "การบ้าน", "quiz": "Quiz"}


def _category_name(p: Project | None, key: str) -> str:
    st = (p.categoryStyle or {}).get(key) if p else None
    return str((st or {}).get("name") or "").strip() or BUILTIN_LABEL.get(key, key)


def _category_list(p: Project) -> list[dict[str, str]]:
    """หมวดทั้งหมดของวิชา: id คือค่าที่ใส่ใน category ของงาน name คือชื่อที่ผู้ใช้เห็น"""
    return [{"id": k, "name": _category_name(p, k)} for k in [*CATEGORIES, *(p.categories or [])]]


def _resolve_category(p: Project | None, v: str) -> str | None:
    """รับได้ทั้งค่าหมวด (id) และชื่อที่ผู้ใช้เห็น คืนค่าหมวด"""
    keys = [*CATEGORIES, *((p.categories or []) if p else [])]
    if v in keys:
        return v
    return next((k for k in keys if _category_name(p, k) == v), None)


def _parse_category(v: Any, project_id: str | None, projects: list[Project]) -> str | None:
    """หมวดพื้นฐาน หรือหมวดที่ตั้งเองในวิชาของงานนั้น (ใช้ชื่อที่เปลี่ยนแล้วก็ได้)"""
    if v in (None, ""):
        return None
    proj = next((p for p in projects if p.id == project_id), None)
    key = _resolve_category(proj, str(v))
    if key:
        return key
    allowed = [_category_name(proj, k) for k in [*CATEGORIES, *((proj.categories or []) if proj else [])]]
    raise ToolError(f"category ต้องเป็น {', '.join(allowed)} หรือ null แต่ได้ {v!r}")


def _custom_categories(v: Any) -> list[str]:
    """ชื่อหมวดที่ตั้งเอง: ตัดช่องว่าง ไม่ซ้ำ ไม่ใช่หมวดพื้นฐาน (key หรือชื่อไทย) ยาวไม่เกิน 30 ตัว"""
    if not isinstance(v, list):
        return []
    builtin = {*CATEGORIES, *CATEGORY_NAMES}
    return [c for c in dict.fromkeys(str(x).strip()[:30] for x in v) if c and c not in builtin]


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
            categories=_custom_categories(args.get("categories")) or None,
        )
        projects.append(p)
        changes.append(Change(kind="add_project", id=p.id, title=p.name))
        return json.dumps({"ok": True, "project": _project_view(p, tasks)}, ensure_ascii=False)

    if name == "update_project":
        target = next((x for x in projects if x.id == str(args.get("id", ""))), None)
        if target is None:
            raise ToolError(f"ไม่พบวิชา/โปรเจกต์ id {args.get('id')!r} ใช้ id จากรายการ")
        p = target.model_copy(deep=True)  # แก้ในสำเนา ถ้าคำสั่งผิดกลางทาง วิชาเดิมไม่เปลี่ยน
        if "name" in args and str(args["name"] or "").strip():
            p.name = str(args["name"]).strip()
        if "due" in args:
            p.due = _parse_date(args["due"]) if args["due"] else None
        if "note" in args:
            p.note = str(args["note"] or "").strip() or None
        cats = list(p.categories or [])
        if args.get("remove_categories"):
            gone = set(_custom_categories(args["remove_categories"]))
            cats = [c for c in cats if c not in gone]
        cats += [c for c in _custom_categories(args.get("add_categories")) if c not in cats]
        p.categories = cats or None
        style = {k: dict(v) for k, v in (p.categoryStyle or {}).items() if k in CATEGORIES or k in cats}
        p.categoryStyle = style
        for raw, new in (args.get("rename_categories") or {}).items():
            key = _resolve_category(p, str(raw))
            if key is None:
                raise ToolError(f"ไม่พบหมวด {raw!r} ในวิชานี้")
            new = str(new or "").strip()[:30]
            if new and any(k != key and (k == new or _category_name(p, k) == new) for k in [*CATEGORIES, *cats]):
                raise ToolError(f"มีหมวดชื่อ {new!r} อยู่แล้ว")
            style.setdefault(key, {})["name"] = new if new and new != BUILTIN_LABEL.get(key, key) else None
            p.categoryStyle = style  # ให้คำสั่งถัดไปเรียกหมวดด้วยชื่อใหม่ได้
        for raw, color in (args.get("category_colors") or {}).items():
            key = _resolve_category(p, str(raw))
            if key is None:
                raise ToolError(f"ไม่พบหมวด {raw!r} ในวิชานี้")
            if color not in (None, "", *COLORS):
                raise ToolError(f"สีต้องเป็น {', '.join(COLORS)} หรือ null")
            style.setdefault(key, {})["color"] = color or None
        style = {k: {a: b for a, b in v.items() if b} for k, v in style.items()}
        p.categoryStyle = {k: v for k, v in style.items() if v} or None
        projects[projects.index(target)] = p
        changes.append(Change(kind="update_project", id=p.id, title=p.name))
        return json.dumps({"ok": True, "project": _project_view(p, tasks)}, ensure_ascii=False)

    if name == "add_task":
        title = str(args.get("title", "")).strip()
        if not title:
            raise ToolError("ต้องมี title")
        pid = _parse_project(args.get("project_id"), projects)
        t = Task(
            id=secrets.token_hex(4), title=title, date=_parse_date(args.get("date")),
            start=_parse_time(args.get("start")), end=_parse_time(args.get("end")),
            priority=bool(args.get("priority", False)),
            projectId=pid,
            due=_parse_date(args["due"]) if args.get("due") else None,
            category=_parse_category(args.get("category"), pid, projects),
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
        if "category" in args:
            t.category = _parse_category(args["category"], t.projectId, projects)
        t.sample = None
        changes.append(Change(kind="update", id=t.id, title=t.title))
        return json.dumps({"ok": True, "task": _task_view(t)}, ensure_ascii=False)

    if name == "delete_task":
        tasks.remove(t)
        changes.append(Change(kind="delete", id=t.id, title=t.title))
        return json.dumps({"ok": True, "deleted": t.title}, ensure_ascii=False)

    raise ToolError(f"ไม่รู้จักเครื่องมือ {name}")


# ---------- backends ----------
def _has_key() -> bool:
    return bool(os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_AUTH_TOKEN"))


def _backend() -> str:
    choice = os.environ.get("ASSISTANT_BACKEND", "").lower()
    if choice in ("api", "openai", "cli"):
        return choice
    if _has_key():
        return "api"
    return "openai" if OPENAI_KEY else "cli"


def _claude_bin() -> str | None:
    return shutil.which("claude") or next(
        (str(p) for p in [Path.home() / ".local/bin/claude"] if p.is_file()), None
    )


_login_cache: tuple[float, bool] = (0.0, False)


def _cli_logged_in() -> bool:
    """claude auth status (เก็บผลไว้ 60 วินาที ไม่ให้เรียกทุกครั้งที่หน้าเว็บถามสถานะ)"""
    global _login_cache
    if time.time() - _login_cache[0] < 60:
        return _login_cache[1]
    ok = False
    exe = _claude_bin()
    if exe:
        try:
            out = subprocess.run([exe, "auth", "status"], capture_output=True, text=True, timeout=20)
            ok = bool(json.loads(out.stdout or "{}").get("loggedIn"))
        except (OSError, subprocess.SubprocessError, json.JSONDecodeError):
            ok = False
    _login_cache = (time.time(), ok)
    return ok


def _configured() -> bool:
    backend = _backend()
    if backend == "api":
        return _has_key()
    if backend == "openai":
        return bool(OPENAI_KEY)
    return _cli_logged_in()


def _context(req: AssistantRequest, tasks: list[Task], projects: list[Project]) -> str:
    today = date.fromisoformat(req.today)
    return (
        f"วันนี้: วัน{THAI_DAYS[today.weekday()]}ที่ {today.isoformat()}"
        + (f" เวลา {req.now}" if req.now else "")
        + "\nวิชาและโปรเจกต์ (JSON):\n"
        + json.dumps([_project_view(p, tasks) for p in projects], ensure_ascii=False)
        + "\nงานปัจจุบัน (JSON):\n"
        + json.dumps([_task_view(t) for t in sorted(tasks, key=lambda t: (t.date, t.start or -1))], ensure_ascii=False)
        + ("\n\n" + TEXT_STYLE if req.channel == "text" else "")
    )


# ---------- endpoints ----------
@app.get("/api/assistant/health")
def health() -> dict:
    backend = _backend()
    model = {"api": MODEL, "openai": OPENAI_MODEL}.get(backend) or os.environ.get("ASSISTANT_MODEL", "default")
    return {"ok": True, "configured": _configured(), "backend": backend, "model": model}


@app.post("/api/assistant")
def chat(req: AssistantRequest) -> AssistantResponse:
    if not _configured():
        raise HTTPException(503, {
            "api": "ยังไม่ได้ตั้งค่า ANTHROPIC_API_KEY",
            "openai": "ยังไม่ได้ตั้งค่า GEMINI_API_KEY หรือ OPENAI_API_KEY",
        }.get(_backend(), "ยังไม่ได้ล็อกอิน Claude Code (รัน claude แล้ว /login)"))
    if _backend() == "cli":
        return chat_cli(req)
    if _backend() == "openai":
        return chat_openai(req)

    tasks = [t.model_copy() for t in req.tasks]
    projects = [p.model_copy() for p in req.projects]
    changes: list[Change] = []

    context = _context(req, tasks, projects)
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
                return AssistantResponse(reply="ขอโทษเมี้ยว เรื่องนี้ช่วยไม่ได้ ลองถามเรื่องตารางงานดูนะเมี้ยว", tasks=req.tasks, projects=req.projects, changes=[])

            messages.append({"role": "assistant", "content": response.content})
            if response.stop_reason == "pause_turn":
                continue
            tool_uses = [b for b in response.content if b.type == "tool_use"]
            if response.stop_reason != "tool_use" or not tool_uses:
                reply = "".join(b.text for b in response.content if b.type == "text").strip()
                return AssistantResponse(reply=reply or "เรียบร้อยเมี้ยว", tasks=tasks, projects=projects, changes=changes)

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

    return AssistantResponse(reply="งานนี้ซับซ้อนเกินไป ลองแบ่งเป็นคำสั่งสั้น ๆ นะเมี้ยว", tasks=tasks, projects=projects, changes=changes)



# ---------- openai backend: OpenAI-compatible API (Gemini, OpenAI, OpenRouter, Groq, Ollama) ----------
OPENAI_TOOLS = [
    {"type": "function", "function": {"name": t["name"], "description": t["description"], "parameters": t["input_schema"]}}
    for t in TOOLS
]


def chat_openai(req: AssistantRequest) -> AssistantResponse:
    assert oai_client is not None
    tasks = [t.model_copy() for t in req.tasks]
    projects = [p.model_copy() for p in req.projects]
    changes: list[Change] = []

    messages: list[dict[str, Any]] = [{"role": t.role, "content": t.text} for t in req.history if t.text.strip()]
    while messages and messages[0]["role"] != "user":
        messages.pop(0)
    messages.insert(0, {"role": "system", "content": SYSTEM})
    messages.append({"role": "user", "content": _context(req, tasks, projects) + "\n\n" + req.message})

    try:
        for _ in range(MAX_TOOL_ROUNDS):
            response = oai_client.chat.completions.create(
                model=OPENAI_MODEL, messages=messages, tools=OPENAI_TOOLS, max_tokens=4000,
            )
            msg = response.choices[0].message
            if not msg.tool_calls:
                reply = (msg.content or "").strip()
                return AssistantResponse(reply=reply or "เรียบร้อยเมี้ยว", tasks=tasks, projects=projects, changes=changes)

            # ส่งข้อความของโมเดลกลับไปทั้งก้อน (Gemini ต้องได้ thought signature ใน tool_calls คืน)
            messages.append(msg.model_dump(exclude_none=True))
            for tc in msg.tool_calls:
                try:
                    args = json.loads(tc.function.arguments or "{}")
                    if not isinstance(args, dict):
                        raise ToolError("arguments ต้องเป็น JSON object")
                    out = run_tool(tc.function.name, args, tasks, projects, changes)
                except (ToolError, json.JSONDecodeError) as e:
                    out = f"Error: {e}"
                messages.append({"role": "tool", "tool_call_id": tc.id, "content": out})
    except openai.AuthenticationError as e:
        raise HTTPException(401, "API key ไม่ถูกต้อง ตรวจ GEMINI_API_KEY / OPENAI_API_KEY") from e
    except openai.RateLimitError as e:
        raise HTTPException(429, "ใช้ AI ครบโควตาหรือเรียกถี่เกินไป รอสักครู่แล้วลองใหม่") from e
    except openai.APIStatusError as e:
        if e.status_code == 400 and "API key" in str(e):
            raise HTTPException(401, "API key ไม่ถูกต้อง ตรวจ GEMINI_API_KEY / OPENAI_API_KEY") from e
        raise HTTPException(502, f"AI ตอบกลับผิดพลาด ({e.status_code})") from e
    except openai.APIConnectionError as e:
        raise HTTPException(502, "เชื่อมต่อ AI ไม่ได้ ตรวจอินเทอร์เน็ต") from e

    return AssistantResponse(reply="งานนี้ซับซ้อนเกินไป ลองแบ่งเป็นคำสั่งสั้น ๆ นะเมี้ยว", tasks=tasks, projects=projects, changes=changes)


# ---------- cli backend: claude -p (สมาชิก claude.ai เช่น Pro) ----------
CLI_SYSTEM = SYSTEM.replace(
    "- เพิ่ม แก้ไข เลื่อน ทำเครื่องหมายเสร็จ และลบงาน โดยเรียกเครื่องมือ add_task / update_task / delete_task",
    "- เพิ่ม แก้ไข เลื่อน ทำเครื่องหมายเสร็จ และลบงาน โดยใส่คำสั่งใน actions (add_task / update_task / delete_task / add_project / update_project)",
) + """
รูปแบบคำตอบ (สำคัญ):
- ตอบเป็น JSON ตาม schema ที่กำหนดเท่านั้น: reply คือข้อความที่จะพูดกับผู้ใช้ actions คือรายการคำสั่งที่จะทำกับตาราง (ว่างได้)
- แต่ละ action มี tool และ input โดย input ใช้ช่องเดียวกับเครื่องมือเหล่านี้:
""" + json.dumps([{k: t[k] for k in ("name", "description", "input_schema")} for t in TOOLS], ensure_ascii=False) + """
- คำสั่งทำตามลำดับใน actions ถ้าสร้างวิชา/โปรเจกต์ใหม่แล้วจะเพิ่มงานเข้าไปในข้อความเดียวกัน ให้ใส่ "ref" (ชื่อชั่วคราว เช่น "p1") ใน input ของ add_project
  แล้วใช้ project_id เป็นค่า ref เดียวกันนั้นในงาน ระบบจะแทนเป็น id จริงให้
- reply ต้องตรงกับสิ่งที่อยู่ใน actions: อย่าบอกว่าทำแล้วถ้าไม่ได้ใส่คำสั่ง
- คุณไม่มีเครื่องมืออื่น อ่านไฟล์หรือรันคำสั่งไม่ได้ ใช้แค่ข้อมูลในข้อความ"""

CLI_SCHEMA = {
    "type": "object",
    "properties": {
        "reply": {"type": "string", "description": "ข้อความภาษาไทยที่จะพูดกับผู้ใช้"},
        "actions": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "tool": {"type": "string", "enum": ["add_task", "update_task", "delete_task", "add_project", "update_project"]},
                    "input": {"type": "object"},
                },
                "required": ["tool", "input"],
            },
        },
    },
    "required": ["reply", "actions"],
}

# โฟลเดอร์ว่างสำหรับรัน claude: ไม่มีไฟล์โปรเจกต์ CLAUDE.md หรือ .mcp.json ให้โหลด
_CLI_CWD = Path(tempfile.gettempdir()) / "muki-assistant"


def _cli_prompt(req: AssistantRequest, tasks: list[Task], projects: list[Project]) -> str:
    today = date.fromisoformat(req.today)
    lines = []
    history = [t for t in req.history if t.text.strip()][-12:]
    if history:
        lines.append("บทสนทนาก่อนหน้า:")
        lines += [f"{'ผู้ใช้' if t.role == 'user' else 'มุกิ'}: {t.text}" for t in history]
        lines.append("")
    lines.append(f"วันนี้: วัน{THAI_DAYS[today.weekday()]}ที่ {today.isoformat()}" + (f" เวลา {req.now}" if req.now else ""))
    lines.append("วิชาและโปรเจกต์ (JSON):")
    lines.append(json.dumps([_project_view(p, tasks) for p in projects], ensure_ascii=False))
    lines.append("งานปัจจุบัน (JSON):")
    lines.append(json.dumps([_task_view(t) for t in sorted(tasks, key=lambda t: (t.date, t.start or -1))], ensure_ascii=False))
    lines.append("")
    if req.channel == "text":
        lines += [TEXT_STYLE, ""]
    lines.append(f"ข้อความล่าสุดของผู้ใช้: {req.message}")
    return "\n".join(lines)


def _run_claude(prompt: str) -> dict[str, Any]:
    exe = _claude_bin()
    if not exe:
        raise HTTPException(503, "ไม่พบโปรแกรม claude (Claude Code) ในเครื่อง")
    _CLI_CWD.mkdir(exist_ok=True)
    cmd = [
        exe, "-p",
        "--output-format", "json",
        "--json-schema", json.dumps(CLI_SCHEMA, ensure_ascii=False),
        "--system-prompt", CLI_SYSTEM,
        "--tools", "",  # ปิดเครื่องมือในตัวทั้งหมด: อ่าน/เขียนไฟล์และรันคำสั่งไม่ได้
        "--strict-mcp-config",  # ไม่ต่อ MCP server ใด ๆ
        "--permission-mode", "dontAsk",
        "--no-session-persistence",
    ]
    if os.environ.get("ASSISTANT_MODEL"):
        cmd += ["--model", os.environ["ASSISTANT_MODEL"]]
    if os.environ.get("ASSISTANT_EFFORT"):
        cmd += ["--effort", os.environ["ASSISTANT_EFFORT"]]
    env = {k: v for k, v in os.environ.items() if k not in ("ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN")}  # ให้ใช้ login ของ claude.ai
    try:
        out = subprocess.run(cmd, input=prompt, capture_output=True, text=True, timeout=CLI_TIMEOUT, cwd=_CLI_CWD, env=env)
    except subprocess.TimeoutExpired as e:
        raise HTTPException(504, "Claude ตอบช้าเกินไป ลองใหม่อีกครั้ง") from e
    try:
        data = json.loads(out.stdout or "{}")
    except json.JSONDecodeError as e:
        raise HTTPException(502, f"อ่านคำตอบจาก claude ไม่ได้: {(out.stderr or out.stdout)[:200]}") from e
    if data.get("is_error") or out.returncode != 0:
        msg = str(data.get("result") or out.stderr or "unknown error")[:300]
        if re.search(r"limit|usage", msg, re.I):
            raise HTTPException(429, "ใช้ Claude ครบโควตาของแพ็กเกจชั่วคราว รอสักพักแล้วลองใหม่")
        if re.search(r"log ?in|auth", msg, re.I):
            raise HTTPException(401, "Claude Code ยังไม่ได้ล็อกอิน (รัน claude แล้ว /login)")
        raise HTTPException(502, f"claude ผิดพลาด: {msg}")
    return data


def chat_cli(req: AssistantRequest) -> AssistantResponse:
    tasks = [t.model_copy() for t in req.tasks]
    projects = [p.model_copy() for p in req.projects]
    changes: list[Change] = []
    data = _run_claude(_cli_prompt(req, tasks, projects))
    out = data.get("structured_output")
    if not isinstance(out, dict):
        # ไม่ได้ JSON ตาม schema (เช่น Claude ปฏิเสธ): ใช้ข้อความที่ได้เป็นคำตอบ ไม่แก้ตาราง
        reply = str(data.get("result") or "").strip() or "ขอโทษเมี้ยว มุกิไม่เข้าใจ ลองพูดใหม่อีกทีนะเมี้ยว"
        return AssistantResponse(reply=reply, tasks=req.tasks, projects=req.projects, changes=[])

    refs: dict[str, str] = {}
    failed: list[str] = []
    for act in out.get("actions") or []:
        name, args = act.get("tool"), dict(act.get("input") or {})
        ref = args.pop("ref", None)
        if args.get("project_id") in refs:
            args["project_id"] = refs[args["project_id"]]
        try:
            run_tool(str(name), args, tasks, projects, changes)
            if name == "add_project" and ref and changes:
                refs[str(ref)] = changes[-1].id
        except ToolError as e:
            failed.append(str(e))
    reply = str(out.get("reply") or "").strip() or "เรียบร้อยเมี้ยว"
    if failed:
        reply += " (บางคำสั่งทำไม่สำเร็จ: " + "; ".join(failed[:2]) + ")"
    return AssistantResponse(reply=reply, tasks=tasks, projects=projects, changes=changes)


# ---------- ที่เก็บข้อมูลกลาง (ให้แอปและบอท Discord ใช้ร่วมกัน) ----------
# แอปบนเว็บยังเก็บสำเนาใน localStorage แต่ซิงก์กับไฟล์นี้ (src/hooks/useServerSync.ts)
# version เพิ่มทุกครั้งที่บันทึก ใช้กันการเขียนทับข้อมูลที่อีกฝั่งเพิ่งแก้
STATE_FILE = Path(os.environ.get("ASSISTANT_STATE_FILE") or Path(__file__).parent / "data" / "state.json")  # เปลี่ยนได้สำหรับทดสอบ
_state_lock = threading.Lock()
_OPTIONAL_TASK_KEYS = ("sample", "projectId", "due", "category", "color")


def _clean_task(t: dict[str, Any]) -> dict[str, Any]:
    """ตัดช่องที่ไม่มีค่าออก ให้ตรงกับชนิด Task ในแอป (start/end เป็น null ได้)"""
    return {k: v for k, v in t.items() if not (k in _OPTIONAL_TASK_KEYS and v in (None, False, ""))}


def _clean_project(p: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in p.items() if not (k in ("note", "categories", "categoryStyle") and not v)}


def load_state() -> dict[str, Any]:
    try:
        data = json.loads(STATE_FILE.read_text(encoding="utf-8"))
        return {"version": int(data.get("version", 0)), "tasks": data.get("tasks", []), "projects": data.get("projects", [])}
    except (OSError, ValueError):
        return {"version": 0, "tasks": [], "projects": []}


def _write_state(tasks: list[dict[str, Any]], projects: list[dict[str, Any]], version: int) -> None:
    STATE_FILE.parent.mkdir(exist_ok=True)
    tmp = STATE_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps({"version": version, "tasks": tasks, "projects": projects, "savedAt": time.time()}, ensure_ascii=False), encoding="utf-8")
    tmp.replace(STATE_FILE)  # เขียนไฟล์ใหม่แล้วสลับ ไม่ให้ไฟล์ขาดครึ่งถ้าโปรแกรมหยุดกลางทาง


class StatePut(BaseModel):
    # รับเป็น dict ดิบ ไม่ผ่านโมเดล Task/Project จะได้ไม่ทำช่องที่เซิร์ฟเวอร์ไม่รู้จักหาย
    tasks: list[dict[str, Any]] = Field(max_length=5000)
    projects: list[dict[str, Any]] = Field(max_length=500)
    base_version: int = Field(alias="baseVersion")


@app.get("/api/assistant/state")
def get_state() -> dict[str, Any]:
    with _state_lock:
        return load_state()


@app.put("/api/assistant/state")
def put_state(body: StatePut) -> dict[str, Any]:
    with _state_lock:
        cur = load_state()
        if body.base_version != cur["version"]:
            # อีกฝั่ง (เช่น บอท) เพิ่งแก้ไป: ส่งข้อมูลล่าสุดกลับให้แอปรวมการแก้ของตัวเองแล้วส่งใหม่
            raise HTTPException(409, detail={"message": "state changed", "state": cur})
        version = cur["version"] + 1
        _write_state([_clean_task(t) for t in body.tasks], [_clean_project(p) for p in body.projects], version)
        return {"version": version}


def mutate_state(fn: Any) -> None:
    """แก้รายการงานในไฟล์กลางภายใต้ล็อก (ใช้โดยตัวซิงก์ Google Calendar) แอปบนเว็บดึงไปเองตอนซิงก์"""
    with _state_lock:
        cur = load_state()
        tasks = fn(cur["tasks"])
        if tasks is not None:
            _write_state([_clean_task(t) for t in tasks], cur["projects"], cur["version"] + 1)


def _read_state_locked() -> dict[str, Any]:
    with _state_lock:
        return load_state()


# ---------- Google Calendar (ซิงก์สองทางกับปฏิทินหลัก ดู gcal.py) ----------
gcal.start_background(_read_state_locked, mutate_state)


@app.get("/api/assistant/gcal")
def gcal_status() -> dict[str, Any]:
    return gcal.status()


@app.post("/api/assistant/gcal/sync")
def gcal_sync_now() -> dict[str, Any]:
    gcal.request_sync()
    return gcal.status()


class RemoteRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    history: list[Turn] = Field(default_factory=list, max_length=30)
    today: str
    now: str | None = None


@app.post("/api/assistant/remote")
def remote_chat(req: RemoteRequest) -> dict[str, Any]:
    """คุยกับ Muki โดยใช้ข้อมูลในไฟล์กลาง (สำหรับบอท Discord) แล้วบันทึกผลกลับ แอปจะดึงไปเองตอนซิงก์"""
    with _state_lock:
        cur = load_state()
    if cur["version"] == 0:
        raise HTTPException(409, "ยังไม่มีข้อมูลบนเซิร์ฟเวอร์ เปิดแอปบนเว็บหนึ่งครั้งเพื่อซิงก์ก่อน")
    res = chat(AssistantRequest(
        message=req.message, history=req.history, today=req.today, now=req.now, channel="text",
        tasks=[Task(**t) for t in cur["tasks"]], projects=[Project(**p) for p in cur["projects"]],
    ))
    if res.changes:
        with _state_lock:
            latest = load_state()
            if latest["version"] != cur["version"]:
                raise HTTPException(409, "ข้อมูลเพิ่งถูกแก้จากแอป ลองสั่งใหม่อีกครั้ง")
            _write_state([_clean_task(t.model_dump()) for t in res.tasks], [_clean_project(p.model_dump()) for p in res.projects], latest["version"] + 1)
    return {"reply": res.reply, "changes": [c.model_dump() for c in res.changes]}
