"""บอท Discord ของ Muki: คุยกับ Muki สั่งงาน สรุปงานตอนเช้า และเตือนเดดไลน์ ผ่าน DM

ใช้ข้อมูลชุดเดียวกับแอป (ไฟล์กลางของเซิร์ฟเวอร์ผู้ช่วย server/data/state.json) ผ่าน HTTP
จึงต้องเปิด `npm run ai` ไว้ด้วย

ตอบเฉพาะเจ้าของ (DISCORD_OWNER_ID) เท่านั้น: ผู้ช่วยใช้ API key หรือบัญชี AI ของเจ้าของ (Gemini ตอนนี้
หรือแพ็กเกจ claude.ai ผ่าน `claude -p` ซึ่งใช้ได้เฉพาะส่วนตัว) ห้ามให้คนอื่นสั่งผ่านบอทนี้

ตั้งค่าใน server/.env (ดู .env.example):
  DISCORD_TOKEN      bot token จาก Discord Developer Portal (ความลับ ห้ามขึ้น git)
  DISCORD_OWNER_ID   user ID ของคุณ (เปิด Developer Mode ใน Discord แล้วคลิกขวาที่ชื่อ → Copy User ID)
  DISCORD_DAILY_TIME เวลาส่งสรุปงานประจำวัน HH:MM (ค่าเริ่มต้น 07:00, เว้นว่าง = ไม่ส่ง)
  DISCORD_REMIND_TIME เวลาเตือนงานที่ต้องส่งพรุ่งนี้ HH:MM (ค่าเริ่มต้น 18:00, เว้นว่าง = ไม่เตือน)
  DISCORD_CHANNEL_ID ID ห้องที่ให้บอทตอบทุกข้อความของคุณโดยไม่ต้อง @ (คั่นหลายห้องด้วย ,)
                     ต้องเปิด Message Content Intent ในหน้า Bot ของ Developer Portal ด้วย
  DISCORD_TZ         เขตเวลา (ค่าเริ่มต้น Asia/Bangkok)
  ASSISTANT_URL      ที่อยู่เซิร์ฟเวอร์ผู้ช่วย (ค่าเริ่มต้น http://127.0.0.1:8766)

Run: npm run bot
"""

from __future__ import annotations

import asyncio
import json
import os
import re
from collections import defaultdict, deque
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

HERE = Path(__file__).parent
THAI_DAYS = ["จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์", "อาทิตย์"]
SUMMARY_WORDS = {"สรุป", "สรุปงาน", "!summary", "!สรุป"}
DISCORD_LIMIT = 1900  # ข้อความ Discord ยาวได้ 2000 ตัวอักษร เผื่อไว้นิดหนึ่ง


def load_env(path: Path) -> None:
    """อ่าน KEY=VALUE จาก .env (ไม่ทับค่าที่ตั้งไว้ใน environment แล้ว)"""
    if not path.is_file():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


# ---------- ข้อความสรุป (แยกเป็นฟังก์ชันล้วน ทดสอบได้โดยไม่ต้องต่อ Discord) ----------
THAI_DAYS_SHORT = ["จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส.", "อา."]
THAI_MONTHS_SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."]


def _fmt_time(m: int | None) -> str:
    return "" if m is None else f"{m // 60:02d}:{m % 60:02d} "


def _thai_date(d: date) -> str:
    return f"วัน{THAI_DAYS[d.weekday()]}ที่ {d.day} {THAI_MONTHS_SHORT[d.month - 1]}"


def _short_date(iso: str, today: date) -> str:
    """วันที่แบบอ่านง่าย: วันนี้ / พรุ่งนี้ / เมื่อวาน / ศ. 20 พ.ย."""
    try:
        d = date.fromisoformat(iso)
    except ValueError:
        return iso
    diff = (d - today).days
    if diff == 0:
        return "วันนี้"
    if diff == 1:
        return "พรุ่งนี้"
    if diff == -1:
        return "เมื่อวาน"
    return f"{THAI_DAYS_SHORT[d.weekday()]} {d.day} {THAI_MONTHS_SHORT[d.month - 1]}"


def _task_line(t: dict[str, Any], names: dict[str, str], today: date, *, show_date: bool = False) -> str:
    """- ⭐ 15:00 การบ้านฟิสิกส์ (ฟิสิกส์) · ส่ง ศ. 20 พ.ย.  (show_date: งานไม่มีเดดไลน์แสดงวันที่ลงไว้)"""
    star = "⭐ " if t.get("priority") else ""
    subject = f" ({names[t['projectId']]})" if t.get("projectId") in names else ""
    if t.get("due"):
        tail = f" · ส่ง {_short_date(t['due'], today)}"
    elif show_date and t.get("date"):
        tail = f" · ลงไว้ {_short_date(t['date'], today)}"
    else:
        tail = ""
    return f"- {star}{_fmt_time(t.get('start'))}{t['title']}{subject}{tail}"


def build_summary(state: dict[str, Any], today: date) -> str:
    """สรุปงานวันนี้ งานที่เลยกำหนด และงานที่ใกล้ถึงเดดไลน์ (ภายใน 2 วัน) เป็นข้อ ๆ"""
    tasks = [t for t in state.get("tasks", []) if not t.get("done")]
    names = {p["id"]: p["name"] for p in state.get("projects", [])}
    iso = today.isoformat()
    soon = (today + timedelta(days=2)).isoformat()

    todays = sorted((t for t in tasks if t["date"] == iso), key=lambda t: (t.get("start") is None, t.get("start") or 0))
    late = sorted((t for t in tasks if (t.get("due") or t["date"]) < iso), key=lambda t: t.get("due") or t["date"])
    near = sorted((t for t in tasks if t.get("due") and iso <= t["due"] <= soon and t["date"] != iso), key=lambda t: t["due"])

    counts = [f"วันนี้ {len(todays)} งาน"]
    if late:
        counts.append(f"เลยกำหนด {len(late)}")
    if near:
        counts.append(f"ใกล้เดดไลน์ {len(near)}")
    parts = [f"🐾 **สรุปงาน{_thai_date(today)}** เมี้ยว", " · ".join(counts)]

    parts.append("\n📅 **วันนี้**")
    parts += [_task_line(t, names, today) for t in todays] or ["- ไม่มีงานลงไว้ ว่างทั้งวันเลยเมี้ยว"]
    if late:
        parts.append("\n⚠️ **เลยกำหนดแล้ว**")
        parts += [_task_line(t, names, today, show_date=True) for t in late]
    if near:
        parts.append("\n⏰ **ใกล้ถึงเดดไลน์**")
        parts += [_task_line(t, names, today) for t in near]
    return "\n".join(parts)


def build_due_tomorrow(state: dict[str, Any], today: date) -> str | None:
    """งานที่ต้องส่งพรุ่งนี้และยังไม่เสร็จ (ไม่มีงาน = ไม่ส่งข้อความ)"""
    tomorrow = (today + timedelta(days=1)).isoformat()
    names = {p["id"]: p["name"] for p in state.get("projects", [])}
    due = [t for t in state.get("tasks", []) if not t.get("done") and t.get("due") == tomorrow]
    if not due:
        return None
    lines = [f"⏰ **พรุ่งนี้ต้องส่ง {len(due)} งาน** อย่าลืมนะเมี้ยว"]
    lines += [_task_line({**t, "due": None}, names, today) for t in due]
    return "\n".join(lines)


def build_changes(changes: list[dict[str, Any]]) -> str:
    """รายการที่บอทเพิ่ม/แก้/ลบ ต่อท้ายคำตอบ"""
    labels = {"add": "➕ เพิ่ม", "update": "✏️ แก้", "delete": "🗑️ ลบ", "add_project": "📚 สร้างวิชา", "update_project": "📚 แก้วิชา"}
    return "\n".join(f"- {labels.get(c.get('kind'), '•')} {c.get('title', '')}" for c in changes)


def clip(text: str) -> str:
    return text if len(text) <= DISCORD_LIMIT else text[: DISCORD_LIMIT - 1] + "…"


# ---------- บอท ----------
def main() -> None:
    load_env(HERE / ".env")
    import aiohttp
    import discord
    from discord.ext import tasks as dtasks

    token = os.environ.get("DISCORD_TOKEN", "").strip()
    owner_raw = os.environ.get("DISCORD_OWNER_ID", "").strip()
    if not token or not owner_raw.isdigit():
        raise SystemExit("ตั้ง DISCORD_TOKEN และ DISCORD_OWNER_ID ใน server/.env ก่อน (ดู server/.env.example)")
    owner_id = int(owner_raw)
    tz = ZoneInfo(os.environ.get("DISCORD_TZ", "Asia/Bangkok"))
    base_url = os.environ.get("ASSISTANT_URL", "http://127.0.0.1:8766").rstrip("/")
    daily_time = os.environ.get("DISCORD_DAILY_TIME", "07:00").strip()
    remind_time = os.environ.get("DISCORD_REMIND_TIME", "18:00").strip()
    sent_file = HERE / "data" / "discord_sent.json"
    chat_channels = {int(c) for c in re.split(r"[,\s]+", os.environ.get("DISCORD_CHANNEL_ID", "")) if c.isdigit()}

    # ข้อความใน DM และข้อความที่ @บอท มีเนื้อหาให้อ่านอยู่แล้ว
    # ห้องที่ตอบโดยไม่ต้อง @ (DISCORD_CHANNEL_ID) ต้องใช้ Message Content intent ซึ่งต้องเปิดใน Developer Portal ด้วย
    intents = discord.Intents.default()
    intents.message_content = bool(chat_channels)
    client = discord.Client(intents=intents)
    history: dict[int, deque[dict[str, str]]] = defaultdict(lambda: deque(maxlen=12))

    def load_sent() -> dict[str, str]:
        try:
            return json.loads(sent_file.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}

    def mark_sent(kind: str, day: str) -> None:
        sent = load_sent()
        sent[kind] = day
        sent_file.parent.mkdir(exist_ok=True)
        sent_file.write_text(json.dumps(sent), encoding="utf-8")

    async def get_state() -> dict[str, Any] | None:
        try:
            async with aiohttp.ClientSession() as s, s.get(f"{base_url}/api/assistant/state", timeout=aiohttp.ClientTimeout(total=10)) as r:
                return await r.json() if r.status == 200 else None
        except (aiohttp.ClientError, asyncio.TimeoutError):
            return None

    async def ask_muki(channel_id: int, text: str) -> str:
        now = datetime.now(tz)
        body = {"message": text, "history": list(history[channel_id]), "today": now.date().isoformat(), "now": now.strftime("%H:%M")}
        try:
            async with aiohttp.ClientSession() as s, s.post(f"{base_url}/api/assistant/remote", json=body, timeout=aiohttp.ClientTimeout(total=150)) as r:
                data = await r.json(content_type=None)
                if r.status != 200:
                    detail = data.get("detail") if isinstance(data, dict) else None
                    return f"อุ๊ย มีปัญหาเมี้ยว: {detail or r.status}"
        except (aiohttp.ClientError, asyncio.TimeoutError):
            return "ต่อเซิร์ฟเวอร์ผู้ช่วยไม่ได้เมี้ยว เปิด `npm run ai` ไว้ด้วยนะเมี้ยว"
        reply = str(data.get("reply", "")).strip() or "เรียบร้อยเมี้ยว"
        history[channel_id].extend([{"role": "user", "text": text}, {"role": "assistant", "text": reply}])
        changes = data.get("changes") or []
        if changes:
            reply += "\n\n" + build_changes(changes)
        return reply

    async def dm_owner(text: str) -> None:
        user = await client.fetch_user(owner_id)
        await user.send(clip(text))

    @dtasks.loop(minutes=1)
    async def scheduler() -> None:
        now = datetime.now(tz)
        hhmm, today = now.strftime("%H:%M"), now.date()
        sent = load_sent()
        for kind, at in (("daily", daily_time), ("remind", remind_time)):
            if not at or hhmm != at or sent.get(kind) == today.isoformat():
                continue
            state = await get_state()
            if state is None:
                continue  # เซิร์ฟเวอร์ปิดอยู่: ข้ามรอบนี้
            text = build_summary(state, today) if kind == "daily" else build_due_tomorrow(state, today)
            if text:
                await dm_owner(text)
            mark_sent(kind, today.isoformat())

    @client.event
    async def on_ready() -> None:
        print(f"Muki bot online as {client.user} — answering only user {owner_id}")
        for cid in chat_channels:
            ch = client.get_channel(cid)
            print(f"  ตอบทุกข้อความในห้อง #{ch.name}" if ch else f"  ⚠️ หาห้อง {cid} ไม่เจอ: เช็ก ID และให้บอทมีสิทธิ์เห็นห้องนี้")
        if not scheduler.is_running():
            scheduler.start()

    @client.event
    async def on_message(message: discord.Message) -> None:
        if message.author.bot or message.author.id != owner_id:
            return  # ตอบเฉพาะเจ้าของ
        is_dm = isinstance(message.channel, discord.DMChannel)
        if not is_dm and message.channel.id not in chat_channels and client.user not in message.mentions:
            return
        text = re.sub(r"<@!?\d+>", "", message.content).strip()
        if not text:
            return
        if text.lower() in SUMMARY_WORDS:
            state = await get_state()
            await message.channel.send(clip(build_summary(state, datetime.now(tz).date()) if state else "ต่อเซิร์ฟเวอร์ผู้ช่วยไม่ได้เมี้ยว"))
            return
        async with message.channel.typing():
            reply = await ask_muki(message.channel.id, text)
        await message.channel.send(clip(reply))

    try:
        client.run(token)
    except discord.PrivilegedIntentsRequired:
        raise SystemExit(
            "ตั้ง DISCORD_CHANNEL_ID ไว้ แต่ยังไม่ได้เปิด Message Content Intent: "
            "ไปที่ Developer Portal → แอปของคุณ → Bot → เปิด Message Content Intent แล้วกด Save Changes"
        ) from None


if __name__ == "__main__":
    main()
