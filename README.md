# Techito Dashboard

แดชบอร์ดจัดตารางชีวิตส่วนตัวของ Techito Tamani มีผู้ช่วย AI ชื่อ **Muki** ที่สั่งงานด้วยภาษาไทยได้ทั้งพิมพ์และพูด

- จัดงานรายวัน/รายสัปดาห์ ดูในปฏิทินเดือนหรือสัปดาห์
- แยกงานตามวิชาและโปรเจกต์ พร้อมความคืบหน้า วันสอบ และเดดไลน์
- คุยกับ Muki ให้เพิ่ม ย้าย ปิด หรือลบงานให้ เช่น "การบ้านฟิสิกส์บทที่ 3 ส่งวันพฤหัส"
- Muki พูดตอบด้วยเสียงไทย (Wayu TTS) และแปลงเสียงด้วยโมเดล RVC ได้
- ใช้ผ่าน Discord ได้ ส่งสรุปงานตอนเช้าและเตือนงานที่ต้องส่งพรุ่งนี้
- ซิงก์สองทางกับ Google Calendar และดึงงานจาก Google Sheet ได้

สร้างด้วย React 19 + TypeScript + Vite ส่วนเซิร์ฟเวอร์เป็น Python (FastAPI) ในโฟลเดอร์ `server/`

---

## เริ่มต้นใช้งาน

ต้องมี Node.js และ [uv](https://docs.astral.sh/uv/) (`brew install uv`)

```bash
npm install
```

```bash
npm run tts:setup
```

`tts:setup` สร้าง Python 3.12 venv ใน `server/` และลงไลบรารีทั้งหมด (มี PyTorch จึงโหลดนาน ทำครั้งเดียว)

```bash
cp server/.env.example server/.env
```

ใส่ค่าใน `server/.env` (ดู [ผู้ช่วย AI](#ผู้ช่วย-ai-muki)) แล้วเปิดแต่ละตัวในเทอร์มินัลแยกกัน:

| คำสั่ง | ทำอะไร | พอร์ต |
|---|---|---|
| `npm run dev` | หน้าเว็บ (hot reload) | 5173 |
| `npm run ai` | เซิร์ฟเวอร์ผู้ช่วย AI + ที่เก็บงานกลาง | 8766 |
| `npm run tts` | เซิร์ฟเวอร์เสียง Wayu/RVC (ไม่บังคับ) | 8765 |
| `npm run bot` | บอท Discord (ไม่บังคับ ต้องเปิด `npm run ai` ด้วย) | – |

Vite ส่ง `/api/assistant` ไปที่ 8766 และ `/api` อื่น ๆ ไปที่ 8765 ให้เอง

> สั่งด้วยเสียงใช้ Web Speech API ของเบราว์เซอร์ ใช้ได้บน Chrome หรือ Edge และต้องเปิดผ่าน `localhost` หรือ HTTPS เท่านั้น

### เปิดแต่หน้าเว็บก็ใช้ได้

ถ้าไม่ได้เปิด `npm run ai` แอปยังทำงานได้ปกติ ข้อมูลเก็บใน localStorage ของเบราว์เซอร์ และแชตจะใช้ตัวแยกคำสั่งภาษาไทยที่มีในแอปแทน (แถบด้านข้างจะบอกสถานะ) ถ้าไม่ได้เปิด `npm run tts` ก็จะใช้เสียงของเบราว์เซอร์แทน

### คำสั่งสำหรับพัฒนา

```bash
npm test           # Vitest แบบ watch (npm run test:run รันรอบเดียว)
npm run lint       # ESLint
npm run typecheck  # TypeScript
npm run build      # build จริง → dist/
npm run preview    # เปิดดูไฟล์ใน dist/
```

---

## การใช้งานหลัก

### วิชาและโปรเจกต์

หน้า **วิชาและโปรเจกต์** แสดงวิชาที่เรียนและโปรเจกต์ที่ทำ แต่ละอันมีสี วันสอบหรือวันส่ง (ไม่บังคับ) และงานของตัวเอง จึงเห็นความคืบหน้า (เสร็จ/ทั้งหมด) งานถัดไป งานที่เลยกำหนด และจำนวนวันที่เหลือ งานที่ผูกกับวิชาจะแสดงสีของวิชานั้นในปฏิทินและรายการงาน ลบวิชาแล้วงานยังอยู่ แค่ไม่ผูกกับวิชาแล้ว

สั่ง Muki ได้ เช่น "เพิ่มวิชาฟิสิกส์ สอบ 15 ธันวาคม"

### งานสำคัญ

กดดาวที่งานเพื่อทำเป็นงานสำคัญ (ฟิลด์ `priority`; Muki ตั้งให้เองเมื่อพูดว่า "ด่วน" หรือ "สำคัญ") งานสำคัญที่ยังไม่เสร็จจะถูกไฮไลต์ทุกที่ และอยู่บนสุดของแต่ละวัน

### เดดไลน์และหมวดงาน

- งานมี `date` (วันที่ลงไว้ทำ) และ `due` (เดดไลน์ ไม่บังคับ) ตั้งได้จากปุ่ม **+ เดดไลน์** ในหน้าวิชา ตอนเพิ่มงาน หรือสั่ง Muki
- งานที่มีเดดไลน์นับว่าเลยกำหนดเมื่อพ้นเดดไลน์แล้วเท่านั้น และขึ้นในการ์ดแจ้งเตือนตั้งแต่ 3 วันก่อนส่ง
- ในหน้าวิชา งานถูกจัดตามวัน แล้วแยกตามหมวด (`category`): **งานในคาบ**, **การบ้าน**, **Quiz** วันที่ผ่านไปแล้วและเสร็จหมดจะพับเก็บไว้
- การ์ด **Task วันนี้** ในหน้าแรกแยกหมวดเหมือนกัน และจำว่าเปิดหมวดไหนไว้

### นำเข้างานจาก Google Sheet

เปิดวิชาหรือโปรเจกต์ แล้ววางลิงก์ Google Sheet ที่ **นำเข้างานจาก Google Sheet**

- Sheet ต้องแชร์แบบ "ทุกคนที่มีลิงก์ดูได้"
- คอลัมน์ที่อ่าน: `วันที่` (เช่น `2 Nov`), `หัวข้อ`, `ช่วงเวลา` (ใช้เป็นหมวดงาน), `ชื่อโจทย์`
- โจทย์ที่ลงวันก่อนวันนี้จะถูกนำเข้าเป็นงานที่เสร็จแล้ว
- แอปจำลิงก์ไว้ กด **ดึงข้อมูลล่าสุด** จะเพิ่มเฉพาะแถวใหม่ งานเดิมและสถานะเสร็จไม่เปลี่ยน

### Google Calendar

ซิงก์สองทางกับปฏิทินหลักของบัญชี Google (ทำงานในเซิร์ฟเวอร์ `npm run ai`) ตั้งค่าครั้งแรกประมาณ 10 นาที ดูขั้นตอนใน [server/GOOGLE_CALENDAR.md](server/GOOGLE_CALENDAR.md)

```bash
npm run gcal-login        # ล็อกอิน Google (เปิดเบราว์เซอร์)
npm run gcal-disconnect   # เลิกเชื่อม
```

---

## ผู้ช่วย AI (Muki)

แชตด้านขวาคุยกับ AI ผ่าน `server/assistant.py` AI เห็นงานปัจจุบันทั้งหมด จึงเพิ่ม ย้าย ปิด ลบงาน หรือตอบคำถามอย่าง "ศุกร์นี้ว่างช่วงไหน" ได้

เลือก AI ได้ 3 แบบ ใส่ค่าใน `server/.env` ระบบเลือกให้เองตามค่าที่มี (บังคับได้ด้วย `ASSISTANT_BACKEND=api|openai|cli`):

| แบบ | ตั้งค่า | หมายเหตุ |
|---|---|---|
| **Gemini (ฟรี)** | `GEMINI_API_KEY` จาก [aistudio.google.com](https://aistudio.google.com) | โมเดลเริ่มต้น `gemini-3.5-flash-lite` ใช้เจ้าอื่นแบบ OpenAI-compatible ได้ด้วย `OPENAI_API_KEY` + `OPENAI_BASE_URL` |
| **Claude API** | `ANTHROPIC_API_KEY` จาก [platform.claude.com](https://platform.claude.com) | โมเดลเริ่มต้น `claude-opus-5-5` เสียเงินตามการใช้ |
| **Claude Pro/Max** | ไม่ต้องใส่ key ล็อกอินครั้งเดียวด้วย `claude` → `/login` | รัน `claude -p` ด้วยบัญชี claude.ai ของคุณ ปิดเครื่องมือทั้งหมดของ Claude Code และรันในโฟลเดอร์ว่าง ตอบประมาณ 5–9 วินาที นับรวมโควตาของแพ็กเกจ |

ลำดับที่ระบบเลือกเมื่อไม่ได้บังคับ: มี Anthropic key → `api`, มี Gemini/OpenAI key → `openai`, ไม่มีเลย → `cli`

> แบบ Claude Pro/Max ใช้ได้**เฉพาะตัวเองบนเครื่องตัวเอง** Anthropic ไม่อนุญาตให้เอาการล็อกอิน claude.ai ไปให้คนอื่นใช้ผ่านแอป ถ้าจะให้คนอื่นใช้ ต้องใช้ API key

ตัวเลือกเพิ่มเติม: `ASSISTANT_MODEL` (เปลี่ยนโมเดล), `ASSISTANT_EFFORT` (Claude API ค่าเริ่มต้น `low`)

### ข้อมูลอยู่ที่ไหน

เมื่อเปิด `npm run ai` เซิร์ฟเวอร์เก็บงานกลางไว้ที่ `server/data/state.json` (ไม่ขึ้น git) หน้าเว็บ บอท Discord และ Google Calendar ใช้ข้อมูลชุดเดียวกัน

หน้าเว็บซิงก์กับเซิร์ฟเวอร์เอง (`src/hooks/useServerSync.ts`): ส่งการแก้ไขภายในประมาณ 0.6 วินาที ดึงข้อมูลทุก 5 วินาทีและตอนกลับมาที่หน้าต่าง ถ้าแก้ทั้งสองฝั่งจะรวมกันตาม id (`src/lib/sync.ts`) ถ้าเซิร์ฟเวอร์ปิดอยู่ แอปใช้ localStorage ต่อและรวมข้อมูลเมื่อซิงก์ครั้งถัดไป

เปิด `npm run ai` ครั้งแรก ให้เปิดหน้าเว็บหนึ่งครั้งเพื่ออัปโหลดงานที่มีอยู่ขึ้นเซิร์ฟเวอร์

---

## ใช้จากมือถือ

ตอนนี้ Muki รันบน Mac แล้วเข้าจากมือถือผ่าน [Tailscale](https://tailscale.com) (เข้าได้เฉพาะเครื่องที่ล็อกอินบัญชี Tailscale เดียวกัน ไม่เปิดสู่อินเทอร์เน็ต)

```bash
npm run online
```

`online` build แอปแล้วเปิด `vite preview` ที่ `127.0.0.1:4173` พร้อม `caffeinate` กันเครื่องหลับ จากนั้นแชร์เข้า tailnet:

```bash
tailscale serve --bg 4173
```

เปิดบนมือถือที่ `https://<ชื่อเครื่อง Mac>.<tailnet>.ts.net` อย่าลืมเปิด `npm run ai` ไว้ด้วย

ถ้าจะย้ายขึ้น VPS (Docker + Tailscale) ดู [deploy/README.md](deploy/README.md)

---

## บอท Discord

`server/discord_bot.py` ให้คุยกับ Muki ผ่าน Discord บอทตอบ**เฉพาะบัญชีของคุณ** (`DISCORD_OWNER_ID`) เพราะผู้ช่วยอาจรันด้วยบัญชี claude.ai ส่วนตัวซึ่งห้ามแชร์

1. ไปที่ [Discord Developer Portal](https://discord.com/developers/applications) → New Application → **Bot** → Reset Token แล้วคัดลอก token (ไม่ต้องเปิด privileged intents)
2. **OAuth2 → URL Generator**: เลือก scope `bot` และสิทธิ์ *Send Messages* แล้วเปิดลิงก์เพื่อเพิ่มบอทเข้าเซิร์ฟเวอร์ของคุณ (ทำครั้งเดียว เพื่อให้ DM บอทได้)
3. ใส่ `DISCORD_TOKEN` และ `DISCORD_OWNER_ID` ใน `server/.env` (หา user ID: Discord → Settings → Advanced → เปิด Developer Mode → คลิกขวาที่ชื่อตัวเอง → Copy User ID)
4. เปิด `npm run ai` แล้วตามด้วย `npm run bot`

วิธีใช้:

- DM บอทได้เลย เช่น "ลงการบ้านฟิสิกส์ส่งศุกร์นี้", "พรุ่งนี้มีอะไร" หรือพิมพ์ `สรุป` เพื่อดูสรุปทันที
- ในห้องของเซิร์ฟเวอร์ให้ @mention บอท หรือใส่ `DISCORD_CHANNEL_ID` (คั่นหลายห้องด้วย `,`) เพื่อให้ตอบทุกข้อความของคุณในห้องนั้น ต้องเปิด **Message Content Intent** ในหน้า Bot ของ portal ด้วย
- บอท DM สรุปงานตอน `DISCORD_DAILY_TIME` (07:00) และงานที่ต้องส่งพรุ่งนี้ตอน `DISCORD_REMIND_TIME` (18:00) เว้นว่างเพื่อปิด เขตเวลาตั้งที่ `DISCORD_TZ`

---

## เสียงของ Muki (TTS)

Muki พูดด้วย [Wayu-Paxa-TTS-Edge](https://huggingface.co/wayu-ai/wayu-paxa-tts-edge) ที่รันในเครื่องด้วย `npm run tts` ครั้งแรกจะโหลดโมเดลจาก Hugging Face ถ้าเซิร์ฟเวอร์ไม่ได้เปิด แอปใช้เสียงของเบราว์เซอร์แทน

**เปลี่ยนเสียง:** แก้ `WAYU_VOICE` ใน `src/hooks/useSpeechSynthesis.ts` เสียงที่มี: `f_teen_bright`, `f_young_bright`, `f_young_clear`, `f_young_warm` (ค่าเริ่มต้น ความเร็ว 0.8), `f_mid_clear`, `f_mid_warm`, `f_elderly_soft`, `f_elderly_low`, `m_teen_bright`, `m_young_clear`, `m_mid_warm`, `m_elderly_deep`

**ปรับเสียง:** หลัง Wayu สร้างเสียง เซิร์ฟเวอร์ปรับ pitch และ formant ได้ด้วย "Change gender" ของ Praat ผ่าน [Parselmouth](https://github.com/YannickJadoul/Parselmouth) (GPL-3.0) เลือกได้ที่ ตั้งค่า → เสียงของ Muki: ปกติ (0 st), น่ารัก (+3 st / 1.1), ลูกแมว (+5 st / 1.18) ถ้าใช้เสียงเบราว์เซอร์จะปรับได้แค่ pitch

**โมเดล RVC:** แปลงเสียงต่อด้วยโมเดล [RVC](https://github.com/RVC-Project/Retrieval-based-Voice-Conversion-WebUI) v2 ผ่าน `infer-rvc-python` (รันบน Apple Silicon MPS ได้)

```bash
mkdir -p server/models server/voices/<name>
```

```bash
curl -L -o server/models/rmvpe.pt https://huggingface.co/lj1995/VoiceConversionWebUI/resolve/main/rmvpe.pt
```

วาง `<name>.pth` (และไฟล์ `.index` ถ้ามี) ใน `server/voices/<name>/` แล้วรีสตาร์ต `npm run tts` ตัวเลือก "โมเดล RVC" จะขึ้นในหน้าตั้งค่า

- RVC รันในโปรเซสแยก (`server/rvc_worker.py`) เพราะ faiss กับ torch มี OpenMP คนละชุด โหลดรวมกันแล้วเซิร์ฟเวอร์ค้างหรือล่มบน macOS ถ้า worker ค้าง จะถูกปิดและเปิดใหม่ในคำขอถัดไป
- ประโยคแรกใช้เวลาประมาณ 10 วินาที หลังจากนั้นประมาณ 2–4 วินาที
- `server/models/` และ `server/voices/` ไม่ขึ้น git ใช้เฉพาะโมเดลเสียงที่คุณมีสิทธิ์ใช้ และอย่าเผยแพร่
- ทดสอบเซิร์ฟเวอร์ตัวที่สองโดยไม่ปิดตัวหลัก: `TTS_PORT=8775 npx vite --port 5198`

> **License:** โมเดล Wayu เป็น **CC BY-NC 4.0 ใช้ได้เฉพาะงานที่ไม่ใช่เชิงพาณิชย์** และต้องให้เครดิต (แสดงไว้ที่ท้ายหน้าแอปแล้ว) ถ้าจะทำเป็นสินค้า ต้องใช้ TTS ที่มี license เชิงพาณิชย์

---

## โครงสร้างโปรเจกต์

```
src/
  App.tsx                 state หลัก: งาน แชต undo ส่งข้อความไป AI หรือตัวแยกคำสั่ง
  styles.css              สไตล์ทั้งหมด (ธีมโปสเตอร์ดำ-ชมพู โหมดสว่าง/มืด ชั้น z-index การเคลื่อนไหว)
  components/
    WelcomeScreen.tsx     หน้าเปิด (Enter = เข้าแดชบอร์ด, Esc = ข้าม)
    TopNav.tsx            เมนูนำทาง + สถานะ AI
    Poster.tsx            ฉากหลัง ตัวละคร วันที่ วงเวทย์ (MagicRing)
    DashboardView.tsx     หน้าแรกแบบคอลลาจ
    DashboardCards.tsx    การ์ดวันนี้ แจ้งเตือน ความคืบหน้า โปรเจกต์ การแข่งขัน
    CalendarView.tsx      ปฏิทินเดือน/สัปดาห์ + รายการของวันที่เลือก
    TaskListView.tsx      งานทั้งหมด: เลยกำหนด กำลังจะถึง เสร็จแล้ว
    ProjectsView.tsx      วิชาและโปรเจกต์
    TaskRow.tsx           งานหนึ่งแถว
    QuickAdd.tsx          ฟอร์มเพิ่ม/แก้ไขงาน
    SheetSync.tsx         ดึงงานจาก Google Sheet
    GoogleSync.tsx        สถานะการซิงก์ Google Calendar
    AssistantPanel.tsx    แชตกับ Muki: ไมค์ ข้อความ ช่องพิมพ์
    Avatar.tsx            รูป Muki พร้อมอารมณ์และท่าพูด
    Highlight.tsx         ไฮไลต์คำสั่ง/วันที่/เวลาในข้อความ
    SettingsView.tsx      หน้าตั้งค่า
    PageWipe.tsx          ทรานซิชันเปลี่ยนหน้า (เงา Muki + โลโก้)
    CatDecor.tsx          แมวตกแต่ง (บนการ์ดและเดินผ่านขอบล่าง คลิกแล้วร้องเหมียว)
    PointerEffects.tsx    รอยเท้าแมวตามเมาส์ เอฟเฟกต์และเสียงตอนคลิก
    FlipClock.tsx         นาฬิกาพลิก 24 ชม.
    Card.tsx              กรอบการ์ด + สถานะโหลด/ผิดพลาด
  hooks/                  เสียงพูด/ฟัง ซิงก์เซิร์ฟเวอร์ ทรานซิชัน ตัวเลขนับขึ้น
  lib/
    tasks.ts              type ของงาน localStorage การค้นหางาน
    projects.ts           type ของวิชา/โปรเจกต์ สี สถิติ
    parser.ts             ประโยคไทย → คำสั่ง (เพิ่ม/ย้าย/เสร็จ/ลบ) ใช้ตอนไม่มี AI
    assistant.ts          client ของเซิร์ฟเวอร์ AI
    sync.ts               รวมข้อมูลระหว่างเบราว์เซอร์กับเซิร์ฟเวอร์
    sheetImport.ts        CSV จาก Google Sheet → งาน
    dashboard.ts          ค่าที่ใช้ในหน้าแรก
    preferences.ts        การตั้งค่าที่เก็บใน localStorage
    *.test.ts             เทสต์ (Vitest)
public/images/            ตัวละคร (ตัด layer จากไฟล์ PSD) รูป Muki และโลโก้ Techito
server/
  assistant.py            เซิร์ฟเวอร์ AI (Claude / Gemini / claude -p) + ที่เก็บงานกลาง
  gcal.py                 ซิงก์ Google Calendar (รันใน assistant.py)
  discord_bot.py          บอท Discord
  server.py               เซิร์ฟเวอร์เสียง (Wayu + Parselmouth)
  rvc_worker.py           โปรเซสแปลงเสียง RVC
  data/                   state.json และไฟล์ Google (ไม่ขึ้น git)
deploy/                   Docker Compose + Tailscale สำหรับ VPS
legacy/                   เวอร์ชันไฟล์เดียวแบบแรก (เก็บไว้ดู)
```
