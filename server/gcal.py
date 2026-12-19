"""ซิงก์งานของ Muki กับ Google Calendar (ปฏิทินหลัก) แบบสองทาง

- งานทุกชิ้นใน Muki (ยกเว้นงานตัวอย่าง) ไปเป็น event ในปฏิทินหลัก งานวิชามีป้าย "[วิชา หมวด]" นำหน้าชื่อ
  งานที่เสร็จแล้วยังอยู่บน Google โดยมี "✓ " นำหน้า
- event ในปฏิทินหลัก (ช่วง PAST_DAYS วันก่อนถึง FUTURE_DAYS วันข้างหน้า) กลายเป็นงานใน Muki
- แก้ / ลบ ฝั่งไหน อีกฝั่งตาม ถ้าแก้งานเดียวกันพร้อมกันทั้งสองฝั่ง ฝั่ง Muki ชนะ
- event ที่ลบจาก Muki ไปอยู่ในถังขยะของ Google Calendar (กู้คืนได้ราว 30 วัน)

ไฟล์ใน data/ (ไม่ขึ้น git):
  google-client.json  OAuth client ที่ผู้ใช้ดาวน์โหลดจาก Google Cloud Console
  google-token.json   สิทธิ์เข้าปฏิทินหลังล็อกอิน (สร้างด้วย `npm run gcal-login`)
  google-service-account.json  (ทางเลือกแทนการล็อกอิน) key ของ Service Account ไม่หมดอายุ
                      ต้องแชร์ปฏิทินให้อีเมลของ Service Account และตั้ง GCAL_CALENDAR_ID เป็นอีเมลของปฏิทินนั้น
                      ถ้ามีไฟล์นี้จะใช้แทน google-token.json
  gcal-map.json       คู่ งาน Muki <-> event Google ที่ซิงก์แล้ว

ตัวซิงก์ (SyncEngine) ไม่เรียก Google ตรง ๆ แต่ผ่าน CalendarApi ทดสอบด้วยปฏิทินปลอมได้ (test_gcal.py)
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import logging
import os
import secrets
import sys
import threading
import time
from pathlib import Path
from typing import Any, Callable, Protocol
from zoneinfo import ZoneInfo

log = logging.getLogger("gcal")

DATA = Path(os.environ.get("GCAL_DATA_DIR") or Path(__file__).parent / "data")
CLIENT_FILE = DATA / "google-client.json"
TOKEN_FILE = DATA / "google-token.json"
SA_FILE = DATA / "google-service-account.json"
MAP_FILE = DATA / "gcal-map.json"
SCOPES = ["https://www.googleapis.com/auth/calendar.events"]
# แบบล็อกอิน: "primary" คือปฏิทินหลักของบัญชีที่ล็อกอิน
# แบบ Service Account: "primary" จะเป็นปฏิทินว่างของ Service Account เอง จึงต้องตั้ง GCAL_CALENDAR_ID เป็นอีเมลปฏิทินที่แชร์ให้
CALENDAR_ID = os.environ.get("GCAL_CALENDAR_ID") or "primary"
PAST_DAYS = 60
FUTURE_DAYS = 400
INTERVAL_S = 60  # ดึงจาก Google ทุกนาที
DONE_MARK = "✓"
# สีของ Muki <-> colorId ของ event ใน Google Calendar
COLOR_TO_GOOGLE = {"violet": "3", "rose": "4", "teal": "7", "amber": "6", "blue": "9", "green": "10"}
GOOGLE_TO_COLOR = {v: k for k, v in COLOR_TO_GOOGLE.items()}
BUILTIN_LABEL = {"class": "งานในคาบ", "homework": "การบ้าน", "quiz": "Quiz"}
# ประเภท event ที่ไม่ใช่นัดจริง (ลางาน, โฟกัส, สถานที่ทำงาน, วันเกิด) ไม่ดึงเข้า Muki
EVENT_TYPES = ("default", "fromGmail")

Task = dict[str, Any]
Event = dict[str, Any]


# ---------- แปลง งาน <-> event ----------
def _category_name(project: dict[str, Any], key: str) -> str:
    style = (project.get("categoryStyle") or {}).get(key) or {}
    return style.get("name") or BUILTIN_LABEL.get(key, key)


def _prefix(task: Task, projects: dict[str, dict[str, Any]]) -> str:
    """ป้ายนำหน้าชื่อของงานวิชา เช่น "[C++ Quiz] " งานที่ไม่ผูกวิชาไม่มี"""
    p = projects.get(task.get("projectId") or "")
    if not p:
        return ""
    parts = [p.get("name", "")]
    if task.get("category"):
        parts.append(_category_name(p, task["category"]))
    return "[" + " ".join(x for x in parts if x) + "] "


def summary_for(task: Task, projects: dict[str, dict[str, Any]]) -> str:
    return (DONE_MARK + " " if task.get("done") else "") + _prefix(task, projects) + task.get("title", "")


def _hm(minutes: int) -> str:
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


def times_for(task: Task, tz: str) -> tuple[dict[str, str], dict[str, str]]:
    day = dt.date.fromisoformat(task["date"])
    start = task.get("start")
    if start is None:  # งานทั้งวัน
        return {"date": day.isoformat()}, {"date": (day + dt.timedelta(days=1)).isoformat()}
    end = task.get("end")
    if end is None or end <= start:
        end = min(start + 60, 24 * 60 - 1)  # Google ต้องมีเวลาจบ: ไม่ได้ตั้งไว้ใช้ 1 ชั่วโมง
    return (
        {"dateTime": f"{day.isoformat()}T{_hm(start)}:00", "timeZone": tz},
        {"dateTime": f"{day.isoformat()}T{_hm(end)}:00", "timeZone": tz},
    )


def event_body(task: Task, projects: dict[str, dict[str, Any]], tz: str) -> Event:
    start, end = times_for(task, tz)
    p = projects.get(task.get("projectId") or "")
    color = task.get("color") if not task.get("category") else None
    color = color or (p.get("color") if p else None)
    desc = []
    if task.get("due"):
        desc.append(f"เดดไลน์ {task['due']}")
    if task.get("priority"):
        desc.append("★ งานสำคัญ")
    return {
        "summary": summary_for(task, projects),
        "start": start,
        "end": end,
        "description": "\n".join(desc),
        "colorId": COLOR_TO_GOOGLE.get(color or ""),
        "extendedProperties": {"private": {"mukiId": task["id"]}},
    }


def task_hash(task: Task, projects: dict[str, dict[str, Any]], tz: str) -> str:
    """ลายนิ้วมือของสิ่งที่ส่งขึ้น Google: เปลี่ยนเมื่องาน (หรือชื่อวิชาที่อยู่ในป้าย) เปลี่ยน"""
    body = event_body(task, projects, tz)
    body.pop("extendedProperties")
    return hashlib.sha256(json.dumps(body, sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:16]


def times_from_event(ev: Event, tz: str) -> tuple[str, int | None, int | None]:
    """(วันที่, เวลาเริ่ม, เวลาจบ) เป็นนาทีหลังเที่ยงคืนตามเขตเวลาของปฏิทิน งานทั้งวันไม่มีเวลา"""
    s, e = ev.get("start") or {}, ev.get("end") or {}
    if "date" in s:
        return s["date"], None, None
    zone = ZoneInfo(tz)
    start = dt.datetime.fromisoformat(s["dateTime"].replace("Z", "+00:00"))
    start = start.astimezone(zone) if start.tzinfo else start
    end_v: int | None = None
    if e.get("dateTime"):
        end = dt.datetime.fromisoformat(e["dateTime"].replace("Z", "+00:00"))
        end = end.astimezone(zone) if end.tzinfo else end
        if end.date() == start.date() and end > start:
            end_v = end.hour * 60 + end.minute
    return start.date().isoformat(), start.hour * 60 + start.minute, end_v


def _split_summary(summary: str, prefix: str) -> tuple[str, bool]:
    s = (summary or "").strip()
    done = s.startswith(DONE_MARK)
    if done:
        s = s[len(DONE_MARK):].strip()
    if prefix and s.startswith(prefix.strip()):
        s = s[len(prefix.strip()):].strip()
    return s, done


def merge_event(task: Task, ev: Event, projects: dict[str, dict[str, Any]], tz: str) -> Task:
    """เอาการแก้ใน Google มาใส่งาน: เทียบกับสิ่งที่ Muki ส่งขึ้นไป เปลี่ยนเฉพาะส่วนที่ต่างจริง
    (เช่น งานไม่มีเวลาจบ บน Google มีจบ +1 ชม. ถ้าผู้ใช้ไม่ได้ขยับเวลา งานก็ยังไม่มีเวลาจบเหมือนเดิม)"""
    new = dict(task)
    pushed = event_body(task, projects, tz)
    if (ev.get("summary") or "") != pushed["summary"]:
        title, done = _split_summary(ev.get("summary") or "", _prefix(task, projects))
        new["title"] = title or task.get("title", "")
        new["done"] = done
    if times_from_event(ev, tz) != times_from_event(pushed, tz):
        new["date"], new["start"], new["end"] = times_from_event(ev, tz)
    if (ev.get("colorId") or None) != pushed["colorId"] and not task.get("category"):
        color = GOOGLE_TO_COLOR.get(ev.get("colorId") or "")
        if color:
            new["color"] = color
        else:
            new.pop("color", None)
    return new


def task_from_event(ev: Event, tz: str, new_id: str) -> Task:
    title, done = _split_summary(ev.get("summary") or "", "")
    date, start, end = times_from_event(ev, tz)
    task: Task = {"id": new_id, "title": title or "(ไม่มีชื่อ)", "date": date, "start": start, "end": end, "priority": False, "done": done}
    color = GOOGLE_TO_COLOR.get(ev.get("colorId") or "")
    if color:
        task["color"] = color
    return task


def _muki_id(ev: Event) -> str | None:
    return ((ev.get("extendedProperties") or {}).get("private") or {}).get("mukiId")


# ---------- ตัวเชื่อม Google ----------
class CalendarApi(Protocol):
    def list(self, time_min: str, time_max: str) -> tuple[list[Event], str]: ...
    def get(self, event_id: str) -> Event | None: ...
    def find(self, muki_id: str) -> Event | None: ...
    def insert(self, body: Event) -> Event: ...
    def patch(self, event_id: str, body: Event) -> Event | None: ...
    def delete(self, event_id: str) -> None: ...


class GoogleApi:
    """เรียก Google Calendar API จริง (ต้องล็อกอินก่อน)"""

    def __init__(self) -> None:
        from googleapiclient.discovery import build

        self.svc = build("calendar", "v3", credentials=load_credentials(), cache_discovery=False)
        self.events = self.svc.events()

    @staticmethod
    def _gone(err: Exception) -> bool:
        status = getattr(getattr(err, "resp", None), "status", None)
        return status in (404, 410)

    def list(self, time_min: str, time_max: str) -> tuple[list[Event], str]:
        out: list[Event] = []
        token = None
        tz = "UTC"
        while True:
            res = self.events.list(calendarId=CALENDAR_ID, timeMin=time_min, timeMax=time_max, singleEvents=True,
                                   maxResults=2500, pageToken=token).execute()
            tz = res.get("timeZone", tz)
            out += res.get("items", [])
            token = res.get("nextPageToken")
            if not token:
                return out, tz

    def get(self, event_id: str) -> Event | None:
        from googleapiclient.errors import HttpError

        try:
            return self.events.get(calendarId=CALENDAR_ID, eventId=event_id).execute()
        except HttpError as err:
            if self._gone(err):
                return None
            raise

    def find(self, muki_id: str) -> Event | None:
        res = self.events.list(calendarId=CALENDAR_ID, privateExtendedProperty=f"mukiId={muki_id}", maxResults=5).execute()
        items = [e for e in res.get("items", []) if e.get("status") != "cancelled"]
        return items[0] if items else None

    def insert(self, body: Event) -> Event:
        return self.events.insert(calendarId=CALENDAR_ID, body=body).execute()

    def patch(self, event_id: str, body: Event) -> Event | None:
        from googleapiclient.errors import HttpError

        try:
            return self.events.patch(calendarId=CALENDAR_ID, eventId=event_id, body=body).execute()
        except HttpError as err:
            if self._gone(err):
                return None
            raise

    def delete(self, event_id: str) -> None:
        from googleapiclient.errors import HttpError

        try:
            self.events.delete(calendarId=CALENDAR_ID, eventId=event_id).execute()
        except HttpError as err:
            if not self._gone(err):
                raise


def has_credentials() -> bool:
    return SA_FILE.is_file() or TOKEN_FILE.is_file()


def load_credentials():
    from google.auth.transport.requests import Request
    from google.oauth2.credentials import Credentials

    if SA_FILE.is_file():
        from google.oauth2 import service_account

        if CALENDAR_ID == "primary":
            raise RuntimeError("ใช้ Service Account ต้องตั้ง GCAL_CALENDAR_ID เป็นอีเมลของปฏิทินที่แชร์ให้ Service Account")
        return service_account.Credentials.from_service_account_file(str(SA_FILE), scopes=SCOPES)
    creds = Credentials.from_authorized_user_file(str(TOKEN_FILE), SCOPES)
    if not creds.valid and creds.expired and creds.refresh_token:
        creds.refresh(Request())
        TOKEN_FILE.write_text(creds.to_json(), encoding="utf-8")
    return creds


def login() -> None:
    """เปิดเบราว์เซอร์ให้ล็อกอิน Google แล้วเก็บสิทธิ์ไว้ใน data/google-token.json"""
    from google_auth_oauthlib.flow import InstalledAppFlow

    if not CLIENT_FILE.is_file():
        sys.exit(f"ไม่พบ {CLIENT_FILE}\nดาวน์โหลด OAuth client (Desktop app) จาก Google Cloud Console แล้ววางไว้ที่นี่ก่อน")
    flow = InstalledAppFlow.from_client_secrets_file(str(CLIENT_FILE), SCOPES)
    creds = flow.run_local_server(port=0, prompt="consent")
    DATA.mkdir(exist_ok=True)
    TOKEN_FILE.write_text(creds.to_json(), encoding="utf-8")
    os.chmod(TOKEN_FILE, 0o600)
    print("เชื่อม Google Calendar แล้ว เปิด/รีสตาร์ท npm run ai แล้วจะเริ่มซิงก์ภายใน 1 นาที")


def remove_pushed(api: CalendarApi, map_file: Path = MAP_FILE) -> int:
    """ลบ event ที่ Muki สร้างขึ้นบน Google (ดูจาก mukiId ที่ฝังไว้) แล้วลบไฟล์คู่ทิ้ง
    นัดที่มาจาก Google เองไม่ถูกแตะ คืนจำนวนที่ลบ"""
    try:
        m = json.loads(map_file.read_text(encoding="utf-8")).get("tasks", {})
    except (OSError, ValueError):
        m = {}
    n = 0
    for tid, rec in m.items():
        ev = api.get(rec["event"])
        if ev and ev.get("status") != "cancelled" and _muki_id(ev) == tid:
            api.delete(rec["event"])
            n += 1
    map_file.unlink(missing_ok=True)
    return n


def disconnect() -> None:
    """เลิกซิงก์: ลบนัดที่ Muki สร้างบน Google ลบสิทธิ์ที่เก็บไว้ งานใน Muki ไม่ถูกแตะ"""
    if not has_credentials():
        sys.exit("ยังไม่ได้เชื่อม Google Calendar")
    answer = input("ลบนัดทั้งหมดที่ Muki สร้างใน Google Calendar แล้วเลิกเชื่อม? (พิมพ์ yes) ")
    if answer.strip().lower() != "yes":
        sys.exit("ยกเลิก")
    n = remove_pushed(GoogleApi())
    TOKEN_FILE.unlink(missing_ok=True)
    SA_FILE.unlink(missing_ok=True)
    print(f"ลบนัดที่ Muki สร้าง {n} รายการ (อยู่ในถังขยะของ Google Calendar 30 วัน) และเลิกเชื่อมแล้ว")


# ---------- ตัวซิงก์ ----------
StateMutator = Callable[[Callable[[list[Task]], list[Task] | None]], None]


class SyncEngine:
    """read_state() คืน {"version", "tasks", "projects"}
    mutate_state(fn) เรียก fn(งานล่าสุด) ภายใต้ล็อกของไฟล์กลาง ถ้า fn คืนรายการใหม่ให้บันทึกและเพิ่ม version"""

    def __init__(self, api: CalendarApi, read_state: Callable[[], dict[str, Any]], mutate_state: StateMutator,
                 map_file: Path = MAP_FILE, today: Callable[[], dt.date] = dt.date.today) -> None:
        self.api = api
        self.read_state = read_state
        self.mutate_state = mutate_state
        self.map_file = map_file
        self.today = today

    def _load_map(self) -> dict[str, dict[str, str]]:
        try:
            return json.loads(self.map_file.read_text(encoding="utf-8")).get("tasks", {})
        except (OSError, ValueError):
            return {}

    def _save_map(self, m: dict[str, dict[str, str]]) -> None:
        self.map_file.parent.mkdir(exist_ok=True)
        tmp = self.map_file.with_suffix(".tmp")
        tmp.write_text(json.dumps({"tasks": m}, ensure_ascii=False), encoding="utf-8")
        tmp.replace(self.map_file)

    def run_once(self) -> dict[str, int]:
        stats = {"pushed": 0, "updatedGoogle": 0, "deletedGoogle": 0, "pulled": 0, "updatedMuki": 0, "deletedMuki": 0}
        state = self.read_state()
        snapshot = {t["id"]: t for t in state["tasks"] if t.get("id") and t.get("date")}
        tasks = {k: t for k, t in snapshot.items() if not t.get("sample")}
        projects = {p["id"]: p for p in state["projects"] if p.get("id")}
        m = self._load_map()

        today = self.today()
        lo, hi = today - dt.timedelta(days=PAST_DAYS), today + dt.timedelta(days=FUTURE_DAYS)
        events, tz = self.api.list(f"{lo.isoformat()}T00:00:00Z", f"{hi.isoformat()}T00:00:00Z")
        evs = {e["id"]: e for e in events if e.get("status") != "cancelled" and e.get("eventType", "default") in EVENT_TYPES}
        in_window = lambda t: lo.isoformat() <= t["date"] < hi.isoformat()  # noqa: E731

        upserts: dict[str, Task] = {}
        deletes: set[str] = set()
        adds: list[Task] = []
        gone: set[str] = set()  # event ที่เพิ่งลบในรอบนี้ (ยังอยู่ในรายการที่ดึงมาตอนต้นรอบ)

        # ต่อคู่ที่หายไปจากไฟล์คู่ (เช่น ไฟล์ถูกลบ) จาก mukiId ที่ฝังใน event กันสร้าง event ซ้ำ
        linked = {rec["event"] for rec in m.values()}
        for ev in evs.values():
            mid = _muki_id(ev)
            if ev["id"] not in linked and mid in tasks and mid not in m:
                m[mid] = {"event": ev["id"], "hash": "", "updated": ""}  # hash ว่าง = ถือว่า Muki แก้ ส่งทับ

        for tid, rec in list(m.items()):
            task = tasks.get(tid)
            ev = evs.get(rec["event"])
            if task is None and tid in snapshot:  # กลายเป็นงานตัวอย่าง: ไม่ยุ่ง
                continue
            if task is None:  # ลบใน Muki
                self.api.delete(rec["event"])
                gone.add(rec["event"])
                del m[tid]
                stats["deletedGoogle"] += 1
                continue
            h = task_hash(task, projects, tz)
            if ev is None:
                if not in_window(task):
                    # อยู่นอกช่วงที่ดึงมา: ส่งเฉพาะการแก้จาก Muki
                    if h != rec["hash"]:
                        res = self.api.patch(rec["event"], event_body(task, projects, tz))
                        if res is None:
                            res = self.api.insert(event_body(task, projects, tz))
                        m[tid] = {"event": res["id"], "hash": h, "updated": res.get("updated", "")}
                        stats["updatedGoogle"] += 1
                    continue
                ev = self.api.get(rec["event"])
                if ev is None or ev.get("status") == "cancelled":  # ลบใน Google
                    if h != rec["hash"]:  # แต่ Muki เพิ่งแก้: เก็บไว้ สร้าง event ใหม่
                        res = self.api.insert(event_body(task, projects, tz))
                        m[tid] = {"event": res["id"], "hash": h, "updated": res.get("updated", "")}
                        stats["pushed"] += 1
                    else:
                        deletes.add(tid)
                        del m[tid]
                        stats["deletedMuki"] += 1
                    continue
            if h != rec["hash"]:  # Muki แก้ (ถ้า Google ก็แก้ด้วย Muki ชนะ)
                res = self.api.patch(ev["id"], event_body(task, projects, tz))
                if res is None:
                    res = self.api.insert(event_body(task, projects, tz))
                m[tid] = {"event": res["id"], "hash": h, "updated": res.get("updated", "")}
                stats["updatedGoogle"] += 1
            elif ev.get("updated", "") != rec["updated"]:  # Google แก้
                new = merge_event(task, ev, projects, tz)
                if new != task:
                    upserts[tid] = new
                    stats["updatedMuki"] += 1
                m[tid] = {"event": ev["id"], "hash": task_hash(new, projects, tz), "updated": ev.get("updated", "")}

        for tid, task in tasks.items():  # งานใหม่ใน Muki (รวมงานเดิมทั้งหมดตอนซิงก์ครั้งแรก)
            if tid not in m:
                # มี event ของงานนี้อยู่แล้ว (ไฟล์คู่หาย และ event อยู่นอกช่วงที่ดึงมา): อัปเดตแทนการสร้างซ้ำ
                old = self.api.find(tid)
                res = (self.api.patch(old["id"], event_body(task, projects, tz)) if old else None) or self.api.insert(event_body(task, projects, tz))
                m[tid] = {"event": res["id"], "hash": task_hash(task, projects, tz), "updated": res.get("updated", "")}
                stats["updatedGoogle" if old else "pushed"] += 1

        linked = {rec["event"] for rec in m.values()}
        for ev in evs.values():  # event ใหม่ใน Google
            if ev["id"] in linked or ev["id"] in gone or (_muki_id(ev) in snapshot):
                continue
            new = task_from_event(ev, tz, "g" + secrets.token_hex(4))
            adds.append(new)
            m[new["id"]] = {"event": ev["id"], "hash": task_hash(new, projects, tz), "updated": ev.get("updated", "")}
            stats["pulled"] += 1

        if upserts or deletes or adds:
            def apply(latest: list[Task]) -> list[Task]:
                out = []
                for t in latest:
                    tid = t.get("id")
                    same = t == snapshot.get(tid)  # แก้ใน Muki ระหว่างซิงก์: ไม่ทับ รอบหน้าส่งการแก้นั้นขึ้น Google
                    if tid in deletes and same:
                        continue
                    out.append(upserts[tid] if tid in upserts and same else t)
                return out + adds

            self.mutate_state(apply)
        self._save_map(m)
        return stats


# ---------- ตัวรันเบื้องหลังในเซิร์ฟเวอร์ ----------
_status: dict[str, Any] = {"connected": False, "running": False, "lastSync": None, "lastError": None, "lastStats": None}
_status_lock = threading.Lock()
_wake = threading.Event()


def status() -> dict[str, Any]:
    with _status_lock:
        return {**_status, "hasClient": CLIENT_FILE.is_file(), "connected": has_credentials()}


def request_sync() -> None:
    _wake.set()


def _set(**kw: Any) -> None:
    with _status_lock:
        _status.update(kw)


def start_background(read_state: Callable[[], dict[str, Any]], mutate_state: StateMutator) -> None:
    """ซิงก์ทุก INTERVAL_S วินาที และเร็วขึ้นเมื่อข้อมูลใน Muki เปลี่ยน (ดูจาก version) ทำงานเมื่อล็อกอินแล้วเท่านั้น"""
    if os.environ.get("GCAL_SYNC", "1") == "0":
        return
    # เซิร์ฟเวอร์ทดสอบที่ใช้ไฟล์ข้อมูลแยก (ASSISTANT_STATE_FILE) ห้ามแตะปฏิทินจริง เว้นแต่ชี้ GCAL_DATA_DIR ไปที่อื่นด้วย
    if os.environ.get("ASSISTANT_STATE_FILE") and not os.environ.get("GCAL_DATA_DIR"):
        return

    def loop() -> None:
        last_version = None
        last_run = 0.0
        engine: SyncEngine | None = None
        while True:
            woke = _wake.wait(5)
            _wake.clear()
            if not has_credentials():
                engine = None
                continue
            version = read_state().get("version")
            due = woke or time.time() - last_run >= INTERVAL_S or (version != last_version and time.time() - last_run >= 10)
            if not due:
                continue
            _set(running=True)
            try:
                engine = engine or SyncEngine(GoogleApi(), read_state, mutate_state)
                stats = engine.run_once()
                _set(lastSync=time.time(), lastError=None, lastStats=stats)
                if any(stats.values()):
                    log.info("gcal sync %s", stats)
            except Exception as err:  # noqa: BLE001 เน็ตหลุด/สิทธิ์หมด: บอกสถานะแล้วลองใหม่รอบหน้า
                engine = None
                _set(lastError=f"{type(err).__name__}: {err}"[:300])
                log.warning("gcal sync failed: %s", err)
            finally:
                last_run = time.time()
                last_version = read_state().get("version")
                _set(running=False)

    threading.Thread(target=loop, name="gcal-sync", daemon=True).start()


if __name__ == "__main__":
    if sys.argv[1:] == ["login"]:
        login()
    elif sys.argv[1:] == ["disconnect"]:
        disconnect()
    else:
        sys.exit("ใช้: npm run gcal-login | npm run gcal-disconnect")
