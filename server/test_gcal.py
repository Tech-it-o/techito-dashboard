"""ทดสอบตัวซิงก์ Google Calendar กับปฏิทินปลอม (ไม่แตะ Google จริง)
รัน: cd server && uv run --python 3.12 python test_gcal.py"""
from __future__ import annotations

import copy
import datetime as dt
import itertools
import tempfile
from pathlib import Path
from typing import Any

import gcal

TODAY = dt.date(2026, 12, 7)
TZ = "Asia/Bangkok"


class FakeCalendar:
    def __init__(self) -> None:
        self.events: dict[str, dict[str, Any]] = {}
        self.deleted: set[str] = set()
        self._ids = itertools.count(1)
        self._clock = itertools.count(1)

    def _stamp(self, ev: dict[str, Any]) -> dict[str, Any]:
        ev["updated"] = f"2026-12-07T00:00:{next(self._clock):02d}Z"
        return ev

    def list(self, time_min: str, time_max: str):
        out = []
        for ev in self.events.values():
            day = (ev["start"].get("date") or ev["start"]["dateTime"])[:10]
            if time_min[:10] <= day < time_max[:10]:
                out.append(copy.deepcopy(ev))
        return out, TZ

    def get(self, event_id: str):
        if event_id in self.deleted:
            return {"id": event_id, "status": "cancelled"}
        return copy.deepcopy(self.events.get(event_id))

    def find(self, muki_id):
        return next((copy.deepcopy(e) for e in self.events.values() if gcal._muki_id(e) == muki_id), None)

    def insert(self, body):
        ev = self._stamp({**copy.deepcopy(body), "id": f"e{next(self._ids)}", "status": "confirmed"})
        self.events[ev["id"]] = ev
        return copy.deepcopy(ev)

    def patch(self, event_id, body):
        if event_id not in self.events:
            return None
        self.events[event_id].update(copy.deepcopy(body))
        return copy.deepcopy(self._stamp(self.events[event_id]))

    def delete(self, event_id):
        self.events.pop(event_id, None)
        self.deleted.add(event_id)

    # แก้จากฝั่ง "ผู้ใช้ใน Google"
    def user_edit(self, event_id, **fields):
        self.events[event_id].update(fields)
        self._stamp(self.events[event_id])

    def user_add(self, summary, start, end):
        ev = self._stamp({"id": f"u{next(self._ids)}", "status": "confirmed", "summary": summary, "start": start, "end": end})
        self.events[ev["id"]] = ev
        return ev["id"]


class Store:
    def __init__(self, tasks, projects):
        self.state = {"version": 1, "tasks": tasks, "projects": projects}

    def read(self):
        return copy.deepcopy(self.state)

    def mutate(self, fn):
        new = fn(copy.deepcopy(self.state["tasks"]))
        if new is not None:
            self.state["tasks"] = new
            self.state["version"] += 1

    def task(self, tid):
        return next((t for t in self.state["tasks"] if t["id"] == tid), None)


def setup():
    tasks = [
        {"id": "dentist", "title": "นัดหมอฟัน", "date": "2026-12-08", "start": 600, "end": None, "priority": True, "done": False, "color": "teal"},
        {"id": "quiz", "title": "Quiz 1", "date": "2026-12-09", "start": None, "end": None, "priority": False, "done": True, "projectId": "p1", "category": "quiz"},
        {"id": "old", "title": "งานเก่ามาก", "date": "2025-01-01", "start": None, "end": None, "priority": False, "done": True},
        {"id": "s", "title": "ตัวอย่าง", "date": "2026-12-08", "start": None, "end": None, "priority": False, "done": False, "sample": True},
    ]
    projects = [{"id": "p1", "name": "C++", "kind": "subject", "color": "violet"}]
    cal, store = FakeCalendar(), Store(tasks, projects)
    tmp = Path(tempfile.mkdtemp()) / "map.json"
    eng = gcal.SyncEngine(cal, store.read, store.mutate, map_file=tmp, today=lambda: TODAY)
    return cal, store, eng


def ev_of(cal, summary_part):
    return next(e for e in cal.events.values() if summary_part in e["summary"])


def check(name, cond):
    print(("ok   " if cond else "FAIL ") + name)
    if not cond:
        raise SystemExit(1)


cal, store, eng = setup()
cal.user_add("ประชุมทีม", {"dateTime": "2026-12-10T14:00:00+07:00"}, {"dateTime": "2026-12-10T15:30:00+07:00"})
cal.user_add("วันหยุด", {"date": "2026-12-25"}, {"date": "2026-12-26"})

s = eng.run_once()
check("first sync pushes every real task (not samples)", s["pushed"] == 3 and len([e for e in cal.events.values() if "mukiId" in str(e)]) == 3)
check("subject task gets [subject category] prefix and done mark", ev_of(cal, "Quiz 1")["summary"] == "✓ [C++ Quiz] Quiz 1")
d = ev_of(cal, "นัดหมอฟัน")
check("timed task without end becomes a 1-hour event", d["start"]["dateTime"].endswith("10:00:00") and d["end"]["dateTime"].endswith("11:00:00"))
check("task color goes to Google colorId", d["colorId"] == "7")
check("all-day task is an all-day event", ev_of(cal, "Quiz 1")["start"] == {"date": "2026-12-09"})
check("Google events become Muki tasks", s["pulled"] == 2)
meet = next(t for t in store.state["tasks"] if t["title"] == "ประชุมทีม")
check("timed Google event keeps its times", (meet["date"], meet["start"], meet["end"]) == ("2026-12-10", 14 * 60, 15 * 60 + 30))
hol = next(t for t in store.state["tasks"] if t["title"] == "วันหยุด")
check("all-day Google event has no time", hol["start"] is None and hol["date"] == "2026-12-25")

s = eng.run_once()
check("second sync with no changes does nothing", not any(s.values()))

# แก้ใน Muki -> Google
store.state["tasks"] = [{**t, "title": "นัดหมอฟัน (เลื่อน)", "start": 690} if t["id"] == "dentist" else t for t in store.state["tasks"]]
s = eng.run_once()
d = ev_of(cal, "นัดหมอฟัน")
check("Muki edit updates the Google event", s["updatedGoogle"] == 1 and d["summary"] == "นัดหมอฟัน (เลื่อน)" and d["start"]["dateTime"].endswith("11:30:00"))
check("…and Muki keeps no end time", store.task("dentist")["end"] is None)

# แก้ใน Google -> Muki
cal.user_edit(d["id"], summary="✓ นัดหมอฟัน (เลื่อน)")
s = eng.run_once()
t = store.task("dentist")
check("Google ✓ ticks the task done, title and times untouched", t["done"] is True and t["title"] == "นัดหมอฟัน (เลื่อน)" and t["start"] == 690 and t["end"] is None)
check("…no echo back to Google", s["updatedGoogle"] == 0)
q = ev_of(cal, "Quiz 1")
cal.user_edit(q["id"], summary="[C++ Quiz] Quiz 1 แก้ชื่อ", start={"date": "2026-12-11"}, end={"date": "2026-12-12"})
eng.run_once()
t = store.task("quiz")
check("Google rename strips the subject prefix; removing ✓ un-ticks; date moves", t["title"] == "Quiz 1 แก้ชื่อ" and t["done"] is False and t["date"] == "2026-12-11" and t["category"] == "quiz")
cal.user_edit(meet_ev := next(e["id"] for e in cal.events.values() if e["summary"] == "ประชุมทีม"), start={"dateTime": "2026-12-10T16:00:00+07:00"}, end={"dateTime": "2026-12-10T17:00:00+07:00"})
eng.run_once()
t = next(t for t in store.state["tasks"] if t["title"] == "ประชุมทีม")
check("Google time change moves the task", (t["start"], t["end"]) == (16 * 60, 17 * 60))

# ลบ
store.state["tasks"] = [t for t in store.state["tasks"] if t["title"] != "ประชุมทีม"]
s = eng.run_once()
check("deleting in Muki deletes the Google event and does not bring the task back", s["deletedGoogle"] == 1 and meet_ev not in cal.events and s["pulled"] == 0 and not any(t["title"] == "ประชุมทีม" for t in store.state["tasks"]))
cal.delete(next(e["id"] for e in cal.events.values() if e["summary"] == "วันหยุด"))
s = eng.run_once()
check("deleting in Google deletes the Muki task", s["deletedMuki"] == 1 and not any(t["title"] == "วันหยุด" for t in store.state["tasks"]))
check("old task outside the window is not deleted", store.task("old") is not None and s["deletedMuki"] == 1)

# ชนกัน: แก้ทั้งสองฝั่ง Muki ชนะ
d = ev_of(cal, "นัดหมอฟัน")
cal.user_edit(d["id"], summary="ชื่อจาก Google")
store.state["tasks"] = [{**t, "title": "ชื่อจาก Muki"} if t["id"] == "dentist" else t for t in store.state["tasks"]]
eng.run_once()
check("edited on both sides: Muki wins", cal.events[d["id"]]["summary"] == "✓ ชื่อจาก Muki" and store.task("dentist")["title"] == "ชื่อจาก Muki")

# ผู้ใช้แก้งานใน Muki ระหว่างที่ตัวซิงก์กำลังทำงาน: ไม่ทับการแก้นั้น
q = ev_of(cal, "Quiz 1")
cal.user_edit(q["id"], summary="[C++ Quiz] จาก Google")
orig_read = store.read
def racing_read():
    snap = orig_read()
    store.state["tasks"] = [{**t, "title": "แก้ใน Muki ระหว่างซิงก์"} if t["id"] == "quiz" else t for t in store.state["tasks"]]
    return snap
eng.read_state = racing_read
eng.run_once()
eng.read_state = orig_read
check("a Muki edit made during a sync is not overwritten", store.task("quiz")["title"] == "แก้ใน Muki ระหว่างซิงก์")
eng.run_once()
check("…and the next sync pushes it to Google", ev_of(cal, "แก้ใน Muki")["summary"] == "[C++ Quiz] แก้ใน Muki ระหว่างซิงก์")

# ไฟล์คู่หาย: ต่อคู่จาก mukiId ไม่สร้าง event ซ้ำ
n = len(cal.events)
eng.map_file.unlink()
s = eng.run_once()
check("lost map file relinks instead of duplicating", len(cal.events) == n and s["pushed"] == 0 and s["pulled"] == 0)

# เปลี่ยนชื่อวิชา -> ป้ายบน Google เปลี่ยนตาม
store.state["projects"] = [{**store.state["projects"][0], "name": "C++ 2"}]
eng.run_once()
check("renaming a subject updates the event prefix", ev_of(cal, "แก้ใน Muki")["summary"].startswith("[C++ 2 Quiz]"))
# เลิกเชื่อม: ลบเฉพาะนัดที่ Muki สร้าง
cal.user_add("นัดของ Google เอง", {"date": "2026-12-20"}, {"date": "2026-12-21"})
eng.run_once()
mine = sum(1 for e in cal.events.values() if gcal._muki_id(e) in {t["id"] for t in store.state["tasks"]} and not gcal._muki_id(e).startswith("g"))
n = gcal.remove_pushed(cal, eng.map_file)
check("disconnect removes only events Muki created", n == mine and any(e["summary"] == "นัดของ Google เอง" for e in cal.events.values()) and not eng.map_file.exists())
print("all gcal sync tests passed")
