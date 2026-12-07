# Techito Dashboard

Personal schedule dashboard by Techito Tamani. The built-in AI assistant is called **Muki**.

React + TypeScript + Vite app for managing a weekly schedule with Thai voice commands.

## Develop

```bash
npm install
npm run dev        # dev server with hot reload → http://localhost:5173
npm test           # Vitest in watch mode (npm run test:run for a single run)
npm run lint       # ESLint
npm run typecheck  # TypeScript
npm run build      # production build → dist/
npm run preview    # serve the production build
```

Voice input uses the browser Web Speech API — use Chrome or Edge. It works on `localhost` or HTTPS only.

## Subjects and projects

The **วิชาและโปรเจกต์** page gives an overview of the subjects you're taking and the projects you
plan to do. Each one has a colour, an optional exam or due date, and its own tasks, so you can see
progress (done / total), what's next, what's overdue and how many days are left. Tasks linked to a
subject or project show its colour in the calendar and task lists. Deleting a subject or project
keeps its tasks; they just become unlinked. With the AI assistant running you can also say things
like "เพิ่มวิชาฟิสิกส์ สอบ 15 ธันวาคม" or "การบ้านฟิสิกส์บทที่ 3 ส่งวันพฤหัส".

## Important tasks

The star on each task marks it as important (the existing `priority` field, which Muki also sets
when you say "ด่วน" or "สำคัญ"). Important open tasks are highlighted in every list and in the calendar, and sit at the top of each day.

## Deadlines

A task has a `date` (the day it is scheduled) and an optional `due` (deadline). Set it from the
subject page (**+ เดดไลน์** on each task, or when adding a task) or ask Muki. Tasks with a deadline
count as overdue only after the deadline, and show in the alerts card from three days before.
Inside a subject, tasks are grouped by day and, within a day, by category: งานในคาบ, การบ้าน and Quiz
(`category`, set when adding a task, from the sheet's `ช่วงเวลา`, or by Muki). Finished past days are folded away.
The dashboard's **Task วันนี้** card shows the same categories as folding sections; the open ones are remembered.

## Import from Google Sheet

Open a subject or project and paste a Google Sheet link under **นำเข้างานจาก Google Sheet**. The
sheet must be shared as "anyone with the link can view". Columns read: `วันที่` (e.g. `2 Nov`),
`หัวข้อ`, `ช่วงเวลา`, `ชื่อโจทย์`. New problems dated before today are imported as done. The link is
remembered, so **ดึงข้อมูลล่าสุด** adds only new rows; existing tasks and their done state are kept.

## AI assistant (Claude)

The chat panel on the right talks to **Claude** (`claude-opus-5-5`) through a small local server,
`server/assistant.py`. Claude sees your current tasks and can add, move, finish and delete
them, or answer questions like "what's free on Friday?". The browser still owns the data
(localStorage); the server only applies Claude's tool calls to the list you send and returns it.

Two ways to sign Claude in — the server picks the API when a key is set, otherwise Claude Code
(force one with `ASSISTANT_BACKEND=api` or `cli`):

- **Claude plan (Pro/Max), no API key:** the server runs Claude Code in print mode
  (`claude -p`) with your own claude.ai login. Sign in once with `claude` → `/login`. Claude
  replies once per message with JSON (a reply plus add/update/delete actions); Claude Code's
  built-in tools (files, shell, web, MCP) are all turned off and it runs in an empty temp folder.
  Messages count toward your plan's usage limits and take about 5–9 s. This is for **personal
  use on your own machine** — Anthropic doesn't allow offering claude.ai login in apps for other
  people; use an API key for that.
- **API key:** `export ANTHROPIC_API_KEY=sk-ant-...` (https://platform.claude.com → API keys);
  a full tool-use loop on `ASSISTANT_MODEL` (default `claude-opus-5-5`). Each message is a paid
  API call.

```bash
npm run tts:setup                     # once — also installs the anthropic SDK
npm run ai                            # assistant server on http://127.0.0.1:8766 (keep it running)
npm run dev                           # Vite proxies /api/assistant → 8766
```

Without a login or key (or with `npm run ai` not running) the app falls back to the built-in Thai
command parser, and the sidebar says so. Optional: `ASSISTANT_MODEL` (CLI: passed to `--model`,
default is Claude Code's), `ASSISTANT_EFFORT` (API default `low`; CLI only when set).

## Discord bot

`server/discord_bot.py` lets you talk to Muki from Discord and get a morning summary and a
deadline reminder by DM. It answers **only your own Discord account** (`DISCORD_OWNER_ID`): the
assistant may be running on your personal claude.ai plan, which must not be shared.

The bot and the web app share one task list: the assistant server keeps it in
`server/data/state.json` (git-ignored), and the app syncs with it (`src/hooks/useServerSync.ts`:
pushes edits within ~0.6 s, pulls every 5 s and on window focus, and merges by id when both sides
changed — `src/lib/sync.ts`). With the server off the app keeps working on localStorage and merges
on the next sync. Open the web app once after starting `npm run ai` so your tasks upload.

1. https://discord.com/developers/applications → New Application → **Bot** → Reset Token, copy it.
   No privileged intents are needed (DMs and @mentions carry their text).
2. **OAuth2 → URL Generator**: scope `bot`, permission *Send Messages* → open the URL and add the bot
   to a server of yours (needed once so you can DM it).
3. `cp server/.env.example server/.env` and fill in `DISCORD_TOKEN` and `DISCORD_OWNER_ID`
   (Discord → Settings → Advanced → Developer Mode, then right-click your name → Copy User ID).
4. Run, alongside `npm run ai`:

```bash
npm run bot
```

DM the bot anything ("ลงการบ้านฟิสิกส์ส่งศุกร์นี้", "พรุ่งนี้มีอะไร"), or `สรุป` for an instant
summary. In a server channel, @mention it — or set `DISCORD_CHANNEL_ID` (and turn on
**Message Content Intent** on the portal's Bot page) so it answers every message of yours there. It DMs you a summary at `DISCORD_DAILY_TIME` (07:00)
and the tasks due tomorrow at `DISCORD_REMIND_TIME` (18:00); leave either empty to turn it off.

## Assistant voice (TTS)

The avatar speaks with **[Wayu-Paxa-TTS-Edge](https://huggingface.co/wayu-ai/wayu-paxa-tts-edge)**,
run locally by a small Python server in `server/`. If that server isn't running, the app
falls back to the browser's built-in voice.

```bash
brew install uv          # once — Python package/version manager
npm run tts:setup        # once — Python 3.12 venv + wayu-tts, PyTorch (large download)
npm run tts              # start the TTS server on http://127.0.0.1:8765 (keep it running)
npm run dev              # in another terminal; Vite proxies /api → the TTS server
```

The first `npm run tts` downloads the model weights from Hugging Face. Change the voice with
`WAYU_VOICE` in `src/hooks/useSpeechSynthesis.ts`. Voices: `f_teen_bright`, `f_young_bright`,
`f_young_clear`, `f_young_warm` (default, speed 0.8), `f_mid_clear`, `f_mid_warm`, `f_elderly_soft`,
`f_elderly_low`, `m_teen_bright`, `m_young_clear`, `m_mid_warm`, `m_elderly_deep`.

**Voice changer:** after Wayu renders a sentence, the server can shift its pitch (semitones) and
formants with Praat's "Change gender" via [Parselmouth](https://github.com/YannickJadoul/Parselmouth)
(`praat-parselmouth`, GPL-3.0). The app sends `pitch`/`formant` with each `/api/tts` request from the
preset picked in Settings → เสียงของ Muki (ปกติ 0 st, น่ารัก +3 st / 1.1, ลูกแมว +5 st / 1.18).
Without the TTS server, the browser voice only gets a higher `pitch`. Restart `npm run tts` after updating.

**RVC voice models:** the server can also convert Wayu's output with an
[RVC](https://github.com/RVC-Project/Retrieval-based-Voice-Conversion-WebUI) v2 model via
`infer-rvc-python` (runs on Apple Silicon MPS, no fairseq). Setup:

```bash
mkdir -p server/models server/voices/<name>
curl -L -o server/models/rmvpe.pt https://huggingface.co/lj1995/VoiceConversionWebUI/resolve/main/rmvpe.pt
# put <name>.pth (and its .index) in server/voices/<name>/, then restart npm run tts
```

RVC runs in its own worker process (`server/rvc_worker.py`): faiss and torch each ship an OpenMP
runtime, and loading both into the server process made it segfault or deadlock on macOS. The server
starts the worker and preloads HuBERT (fetched from Hugging Face once) and RMVPE at launch; the first
RVC sentence takes ~10 s, later ones ~2–4 s. A hung worker is killed and restarted on the next request. The option "โมเดล RVC" appears in Settings once a model is found. `server/models/`
and `server/voices/` are git-ignored: only use voice models you have the rights to, and don't
publish them. For a test server alongside the main one: `TTS_PORT=8775 npx vite --port 5198`.

> **License:** the model weights are **CC BY-NC 4.0 — non-commercial use only**, attribution
> required (shown in the app footer). For a commercial product, use a commercially licensed TTS.

## Structure

```
src/
  main.tsx                      entry point
  App.tsx                       state: tasks, chat, undo; sends messages to Claude or the parser
  styles.css                    all styles (poster theme from the character's black and magenta, light/dark variables, z-index layers, motion)
  components/
    WelcomeScreen.tsx           opening screen, shown on every load (Enter = dashboard, Esc = skip)
    TopNav.tsx                  navigation + AI status
    Poster.tsx                  backdrop, character layer, poster date
    DashboardView.tsx           collage home page
    DashboardCards.tsx          today, alerts, progress, projects, competitions
    PageWipe.tsx                page transition overlay (Muki silhouette, see --cat-mask in styles.css)
    CatDecor.tsx                decorative cats: CardCat (on the progress-ring card) and WalkingCat
                                (walks along the bottom edge every 2–3 min); click either cat to make it meow
                                (meow in lib/sounds.ts); off via Settings → ของตกแต่งเคลื่อนไหว
    PointerEffects.tsx          cat-paw mouse trail, click effect (paw stamp or anime sparkle) and click sound
    SettingsView.tsx            settings page: choose the click effect
    SheetSync.tsx               link a Google Sheet to a subject and pull its problems as tasks
    FlipClock.tsx               24-hour flip clock
    Card.tsx                    card shell with loading / error states and error boundary
    CalendarView.tsx            month / week grid + agenda for the selected day
    TaskListView.tsx            all tasks: overdue, upcoming by day, done
    ProjectsView.tsx            subjects and projects: progress, due dates, their tasks
    TaskRow.tsx                 one task (checkbox, time, title, delete)
    AssistantPanel.tsx          chat with the assistant: mic, messages, composer
    Highlight.tsx               command text with highlighted command/date/time parts
    Avatar.tsx                  Muki's picture, with mood and speaking animation
  hooks/
    useSpeechRecognition.ts     Web Speech API wrapper
    useSpeechSynthesis.ts       assistant voice (Wayu TTS or browser)
    usePageTransition.ts        page transition timing, interrupts, reduced motion
  lib/
    assistant.ts                client for the Claude assistant server
    parser.ts                   Thai sentence → command (add/move/done/delete)
    parser.test.ts              parser tests
    tasks.ts                    Task type, localStorage, fuzzy task lookup
    projects.ts                 Project type (subject / project), colours, progress stats
    dashboard.ts                values derived for the dashboard: today summary, alerts
    preferences.ts              user settings kept in localStorage (click effect, linked sheets)
    sheetImport.ts              Google Sheet CSV → tasks (date, topic, period, problem name)
public/
  images/character.png          main character cut-out, exported from the PSD with the ring layer
                                (Layer 52) and background hidden; the ring is drawn live by
                                MagicRing in Poster.tsx (ellipse measured from that layer)
  images/character-hand.png     the pen-holding arm only (PSD "Folder 3"), same frame as
                                character.png; layered above the front ring so it passes under the pen
  images/muki-avatar.png        Muki avatar
  images/logo-techito.svg       "Techito" handwritten logo (from the user's logo PDF), shown on the
                                page transition as a CSS mask (.wipe-logo in styles.css)
server/
  server.py                     local TTS server (FastAPI + wayu-tts)
  assistant.py                  AI assistant server (FastAPI; Anthropic SDK or `claude -p`) + shared task store
  discord_bot.py                Discord bot (owner-only DMs, daily summary, deadline reminder)
  gcal.py                       two-way Google Calendar sync (runs inside the AI server; setup in GOOGLE_CALENDAR.md)
legacy/                         original single-file version (for reference)
```
