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

## Deadlines

A task has a `date` (the day it is scheduled) and an optional `due` (deadline). Set it from the
subject page (**+ เดดไลน์** on each task, or when adding a task) or ask Muki. Tasks with a deadline
count as overdue only after the deadline, and show in the alerts card from three days before.
Inside a subject, tasks are grouped by day; finished past days are folded away.

## Import from Google Sheet

Open a subject or project and paste a Google Sheet link under **นำเข้างานจาก Google Sheet**. The
sheet must be shared as "anyone with the link can view". Columns read: `วันที่` (e.g. `2 Nov`),
`หัวข้อ`, `ช่วงเวลา`, `ชื่อโจทย์`. New problems dated before today are imported as done. The link is
remembered, so **ดึงข้อมูลล่าสุด** adds only new rows; existing tasks and their done state are kept.

## AI assistant (Claude)

The chat panel on the right talks to **Claude** (`claude-opus-5-5`) through a small local server,
`tts-server/assistant.py`. Claude sees your current tasks and can add, move, finish and delete
them, or answer questions like "what's free on Friday?". The browser still owns the data
(localStorage); the server only applies Claude's tool calls to the list you send and returns it.

```bash
export ANTHROPIC_API_KEY=sk-ant-...   # https://platform.claude.com → API keys
npm run tts:setup                     # once — also installs the anthropic SDK
npm run ai                            # assistant server on http://127.0.0.1:8766 (keep it running)
npm run dev                           # Vite proxies /api/assistant → 8766
```

Without the key (or with `npm run ai` not running) the app falls back to the built-in Thai
command parser, and the sidebar says so. Optional settings: `ASSISTANT_MODEL` (default
`claude-opus-5-5`) and `ASSISTANT_EFFORT` (default `low`, for quick chat replies). Each message is
a paid API call.

## Assistant voice (TTS)

The avatar speaks with **[Wayu-Paxa-TTS-Edge](https://huggingface.co/wayu-ai/wayu-paxa-tts-edge)**,
run locally by a small Python server in `tts-server/`. If that server isn't running, the app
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
    PageWipe.tsx                page transition overlay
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
  images/character.png          main character cut-out
  images/muki-avatar.png        Muki avatar
tts-server/
  server.py                     local TTS server (FastAPI + wayu-tts)
  assistant.py                  AI assistant server (FastAPI + Anthropic SDK)
legacy/                         original single-file version (for reference)
```
