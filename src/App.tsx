import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { parse, type Command } from './lib/parser';
import { describe, findTask, loadTasks, saveTasks, spokenWhen, todayYmd, uid, type Task } from './lib/tasks';
import { askAssistant, checkAssistant, toSpoken, AssistantError, type AiStatus, type ChatTurn } from './lib/assistant';
import { useSpeechSynthesis } from './hooks/useSpeechSynthesis';
import { MUKI_VOICE_OFF_KEY, MUTE_KEY, playSfx } from './lib/sounds';
import { TopNav, type View } from './components/TopNav';
import { DashboardView } from './components/DashboardView';
import { WelcomeScreen } from './components/WelcomeScreen';
import { CharacterLayer, PosterBackdrop } from './components/Poster';
import { CardBoundary } from './components/Card';
import { todaySummary } from './lib/dashboard';
import { mergeImported, type ImportedTask } from './lib/sheetImport';
import { usePageTransition } from './hooks/usePageTransition';
import { PageWipe } from './components/PageWipe';
import { CalendarView, type CalMode } from './components/CalendarView';
import { TaskListView } from './components/TaskListView';
import { ProjectsView } from './components/ProjectsView';
import { SettingsView } from './components/SettingsView';
import { loadProjects, saveProjects, type Project } from './lib/projects';
import { AssistantPanel, type ChatMsg } from './components/AssistantPanel';
import { meowify } from './lib/meow';
import { useServerSync } from './hooks/useServerSync';
import { ProjectsContext } from './lib/projectsContext';
import { mergeById } from './lib/sync';
import type { NewTask } from './components/QuickAdd';

const MODE_KEY = 'voice-planner.calmode';
const VIEW_KEY = 'voice-planner.view';
const VIEWS: View[] = ['dashboard', 'calendar', 'tasks', 'projects', 'settings'];
const VIEW_LABEL: Record<View, string> = { dashboard: 'แดชบอร์ด', calendar: 'ปฏิทิน', tasks: 'งานทั้งหมด', projects: 'วิชาและโปรเจกต์', settings: 'ตั้งค่า' };
const SHEET_SCRIPT: Record<Exclude<View, 'dashboard'>, string> = { calendar: 'calendar', tasks: 'my tasks', projects: 'subjects', settings: 'settings' };

/** ผลของคำสั่งพื้นฐาน (ตัวแยกคำสั่งในเครื่อง ใช้เมื่อผู้ช่วย AI ไม่พร้อม) */
type RuleResult =
  | { ok: true; next: Task[]; body: ReactNode; say: string; focus: { task?: Task; date?: string } }
  | { ok: false; body: string; say: string };

function runRules(cmd: Command, tasks: Task[]): RuleResult | null {
  if (!cmd.text) return null;
  const fail = (body: string, say: string): RuleResult => ({ ok: false, body, say });

  if (cmd.type === 'add') {
    if (!cmd.title) return fail('ไม่ได้ยินชื่องาน ลองอีกครั้ง เช่น “พรุ่งนี้ 10 โมง ประชุมทีม”', 'อุ๊ย ไม่ได้ยินชื่องานเลยค่า ลองพูดใหม่อีกทีน้า');
    const t: Task = { id: uid(), title: cmd.title, date: cmd.date || todayYmd(), start: cmd.start, end: cmd.end, priority: cmd.priority, done: false };
    return { ok: true, next: [...tasks, t], body: <>เพิ่ม <b>{t.title}</b> {describe(t)} แล้วเมี้ยว</>,
      say: `เพิ่ม ${t.title} ${spokenWhen(t)}${t.priority ? ' เป็นงานด่วนนะเมี้ยว' : ''} ให้แล้วเมี้ยว`, focus: { task: t } };
  }

  const found = findTask(tasks, cmd.title, cmd.type === 'move' ? null : cmd.date);
  if (!found) return fail(`ไม่พบงานที่ชื่อคล้าย “${cmd.title || '…'}” ลองพูดชื่องานให้ชัดขึ้นนะเมี้ยว`,
    `หางาน${cmd.title ? ` ${cmd.title}` : ''} ไม่เจอเมี้ยว ลองบอกชื่องานอีกทีนะเมี้ยว`);

  if (cmd.type === 'delete') {
    return { ok: true, next: tasks.filter((x) => x.id !== found.id), body: <>ลบ <b>{found.title}</b> แล้วเมี้ยว</>,
      say: `ลบ ${found.title} ให้แล้วเมี้ยว`, focus: { date: found.date } };
  }
  if (cmd.type === 'done') {
    const t = { ...found, done: true };
    return { ok: true, next: tasks.map((x) => (x.id === t.id ? t : x)), body: <>ทำเครื่องหมายเสร็จ: <b>{t.title}</b></>,
      say: `เก่งมากเมี้ยว ${t.title} เสร็จแล้ว`, focus: { task: t } };
  }
  // move
  if (!cmd.date && cmd.start == null) return fail(`จะเลื่อน “${found.title}” ไปเมื่อไหร่ ลองบอกวันหรือเวลาด้วยนะเมี้ยว`,
    `จะให้เลื่อน ${found.title} ไปวันไหน เวลาเท่าไหร่ดีเมี้ยว`);
  const len = found.start != null && found.end != null ? found.end - found.start : null;
  const t = { ...found };
  if (cmd.date) t.date = cmd.date;
  if (cmd.start != null) { t.start = cmd.start; t.end = cmd.end ?? (len != null ? cmd.start + len : null); }
  return { ok: true, next: tasks.map((x) => (x.id === t.id ? t : x)), body: <>เลื่อน <b>{t.title}</b> ไป {describe(t)} แล้วเมี้ยว</>,
    say: `เลื่อน ${t.title} ไป${spokenWhen(t)} ให้แล้วเมี้ยว`, focus: { task: t } };
}

export default function App() {
  const [tasks, setTasks] = useState<Task[]>(loadTasks);
  const [selected, setSelected] = useState(todayYmd);
  const [view, setViewState] = useState<View>(() => VIEWS.find((v) => v === localStorage.getItem(VIEW_KEY)) ?? 'dashboard');
  /** หน้า Welcome: แสดงทุกครั้งที่เปิดเว็บ เข้าแล้วจำวิธีเข้าไว้ใช้กำหนด animation */
  const [entered, setEntered] = useState<'enter' | 'skip' | null>(null);
  const setView = useCallback((v: View) => {
    setViewState(v);
    try { localStorage.setItem(VIEW_KEY, v); } catch { /* ignore */ }
  }, []);
  const [calMode, setCalMode] = useState<CalMode>(() => (localStorage.getItem(MODE_KEY) === 'week' ? 'week' : 'month'));
  const [projects, setProjects] = useState<Project[]>(loadProjects);
  /** การเปลี่ยนแปลงล่าสุดที่ย้อนกลับได้: เก็บทั้งก่อนและหลัง ตอนย้อนกลับจะถอยเฉพาะสิ่งที่การเปลี่ยนแปลงนี้แก้
   *  การแก้ที่เกิดทีหลัง (ซิงก์จากบอท Discord, Google Calendar) จึงไม่หายไปด้วย */
  const [undoStack, setUndo] = useState<Snapshot & { after: Snapshot; msgId: string | null } | null>(null);
  const [flashId, setFlashId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [busy, setBusy] = useState(false);
  const [aiStatus, setAiStatus] = useState<AiStatus>('checking');
  const [muted, setMuted] = useState(() => localStorage.getItem(MUTE_KEY) === '1');
  const [voiceOff, setVoiceOff] = useState(() => localStorage.getItem(MUKI_VOICE_OFF_KEY) === '1');
  const { wipe, run: runWipe, cancel: cancelWipe } = usePageTransition();
  const tts = useSpeechSynthesis('th-TH');
  const { speak, cancel } = tts;
  const tasksRef = useRef(tasks);
  const projectsRef = useRef(projects);

  useEffect(() => { saveTasks(tasks); tasksRef.current = tasks; }, [tasks]);
  useEffect(() => { saveProjects(projects); projectsRef.current = projects; }, [projects]);
  // ซิงก์กับไฟล์กลางบนเซิร์ฟเวอร์ผู้ช่วย ให้บอท Discord เห็นและแก้งานชุดเดียวกัน
  const { online: synced } = useServerSync(tasks, projects, setTasks, setProjects);
  useEffect(() => { checkAssistant().then(setAiStatus); }, []);

  const say = useCallback((text: string, tone: ChatMsg['tone']) => {
    if (muted) return;
    playSfx(tone === 'ok' ? 'success' : tone === 'err' ? 'error' : 'info');
    if (!voiceOff) speak(text, 400); // รอให้เสียง "ติ๊ง" จบก่อนค่อยพูด
  }, [muted, voiceOff, speak]);

  // ทุกข้อความที่ Muki พูดลงท้ายด้วย "เมี้ยว" รวมถึงคำตอบจาก AI ที่อาจยังลงท้ายด้วย ค่ะ/ครับ
  const reply = useCallback((msg: Omit<ChatMsg, 'id' | 'role'>, spoken = msg.text) => {
    const id = uid();
    setMessages((m) => [...m, { id, role: 'assistant', ...msg, text: meowify(msg.text) }]);
    say(meowify(spoken), msg.tone);
    return id;
  }, [say]);

  const apply = useCallback((next: Task[], before: Task[], msgId: string, focus: { task?: Task; date?: string }) => {
    setTasks(next);
    const projects = projectsRef.current;
    setUndo({ tasks: before, projects, after: { tasks: next, projects }, msgId });
    if (focus.task) setSelected(focus.task.date);
    else if (focus.date) setSelected(focus.date);
    setFlashId(focus.task?.id ?? null);
  }, []);

  const ruleReply = useCallback((cmd: Command, prefix = '') => {
    const before = tasksRef.current;
    const r = runRules(cmd, before);
    if (!r) return;
    if (!r.ok) { reply({ text: prefix + r.body, tone: 'err' }, r.say); return; }
    const id = reply({ text: r.say, body: <>{prefix}{r.body}</>, tone: 'ok' });
    apply(r.next, before, id, r.focus);
  }, [reply, apply]);

  const send = useCallback(async (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    const cmd = parse(clean);
    const history: ChatTurn[] = messages.map((m) => ({ role: m.role, text: m.text }));
    setMessages((m) => [...m, { id: uid(), role: 'user', text: clean, cmd: aiStatus === 'ready' ? undefined : cmd }]);

    if (aiStatus !== 'ready') { ruleReply(cmd); return; }

    setBusy(true);
    const before = tasksRef.current;
    const projectsBefore = projectsRef.current;
    try {
      const res = await askAssistant(clean, history, before, projectsBefore);
      const changed = res.changes.length > 0;
      const id = reply({ text: res.reply, tone: changed ? 'ok' : '' }, toSpoken(res.reply));
      if (changed) {
        // AI ตอบช้าได้หลายวินาที ระหว่างนั้นผู้ใช้หรือการซิงก์อาจแก้งานไปแล้ว
        // จึงใส่เฉพาะสิ่งที่ AI เปลี่ยน (เทียบกับตอนส่ง) ลงบนข้อมูลปัจจุบัน แทนการเอาผลของ AI มาทับทั้งชุด
        const nextTasks = mergeById(tasksRef.current, res.tasks, before);
        const nextProjects = mergeById(projectsRef.current, res.projects, projectsBefore);
        const lastKept = [...res.changes].reverse().find((c) => c.kind === 'add' || c.kind === 'update');
        const task = lastKept && nextTasks.find((t) => t.id === lastKept.id);
        apply(nextTasks, tasksRef.current, id, { task });
        setProjects(nextProjects);
        if (res.changes.some((c) => c.kind === 'add_project')) setView('projects');
        setUndo({ tasks: tasksRef.current, projects: projectsRef.current, after: { tasks: nextTasks, projects: nextProjects }, msgId: id });
      }
    } catch (e) {
      const err = e instanceof AssistantError ? e : new AssistantError('ผู้ช่วยตอบกลับผิดพลาด', 0);
      if (err.status === 0 || err.status === 503) setAiStatus(err.status === 503 ? 'no-key' : 'offline');
      ruleReply(cmd, `ใช้ผู้ช่วย AI ไม่ได้ตอนนี้ (${err.message}) จึงใช้คำสั่งพื้นฐานแทน: `);
    } finally {
      setBusy(false);
    }
  }, [messages, aiStatus, reply, apply, ruleReply, setView]);

  const onVoiceError = useCallback((text: string) => {
    reply({ text, tone: 'err' }, `อุ๊ย ${text.replace(/[“”]/g, '')} นะเมี้ยว`);
  }, [reply]);

  const undo = () => {
    if (!undoStack) return;
    // ถอยเฉพาะสิ่งที่การเปลี่ยนแปลงนั้นแก้ (after → before) บนข้อมูลปัจจุบัน
    setTasks(mergeById(tasksRef.current, undoStack.tasks, undoStack.after.tasks));
    setProjects(mergeById(projectsRef.current, undoStack.projects, undoStack.after.projects));
    setUndo(null);
    setFlashId(null);
    reply({ text: 'ย้อนกลับให้แล้วเมี้ยว', tone: '' });
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    if (next) cancel();
    try { localStorage.setItem(MUTE_KEY, next ? '1' : '0'); } catch { /* ignore */ }
  };

  const setMukiVoice = (on: boolean) => {
    setVoiceOff(!on);
    if (!on) cancel();
    try { localStorage.setItem(MUKI_VOICE_OFF_KEY, on ? '0' : '1'); } catch { /* ignore */ }
  };

  /** ปุ่มลำโพงในแผง Muki: เปิด/ปิดเฉพาะเสียงพูด ถ้าปิดทุกเสียงอยู่ กดแล้วเปิดเสียงกลับมาทั้งหมด */
  const toggleMukiVoice = () => {
    if (muted) { toggleMute(); setMukiVoice(true); return; }
    setMukiVoice(voiceOff);
  };

  const changeMode = (mode: CalMode) => {
    setCalMode(mode);
    try { localStorage.setItem(MODE_KEY, mode); } catch { /* ignore */ }
  };

  const selectDay = (date: string) => { setSelected(date); setFlashId(null); };
  /** แก้ไขด้วยมือ: เก็บสถานะเดิมไว้ให้กด "ย้อนกลับ" ได้ */
  const edit = (nextTasks: Task[], nextProjects: Project[] = projects) => {
    setUndo({ tasks, projects, after: { tasks: nextTasks, projects: nextProjects }, msgId: null });
    setTasks(nextTasks);
    setProjects(nextProjects);
  };
  const toggleDone = (t: Task, done: boolean) => edit(tasks.map((x) => (x.id === t.id ? { ...x, done } : x)));
  const remove = (t: Task) => edit(tasks.filter((x) => x.id !== t.id));
  /** ทำเครื่องหมายงานสำคัญ (ใช้ฟิลด์ priority เดิม ซึ่ง Muki ตั้งให้เมื่อผู้ใช้บอกว่าด่วนหรือสำคัญ) */
  const togglePriority = (t: Task) =>
    edit(tasks.map((x) => (x.id === t.id ? { ...x, priority: !x.priority, sample: undefined } : x)));
  /** แก้งานจากฟอร์มแก้ไข (ช่องเดียวกับตอนเพิ่ม) เลื่อนเวลาเริ่มแล้วเวลาจบเลื่อนตามโดยคงระยะเวลาเดิม */
  const editTask = (t: Task, v: NewTask) =>
    edit(tasks.map((x) => (x.id === t.id ? withoutEmpty({ ...x, ...v, end: shiftEnd(x, v.start), sample: undefined }) : x)));

  const saveProject = (p: Project | Omit<Project, 'id'>) => {
    if ('id' in p) edit(tasks, projects.map((x) => (x.id === p.id ? p : x)));
    else edit(tasks, [...projects, { ...p, id: uid() }]);
  };
  const deleteProject = (p: Project) => edit(
    tasks.map((t) => (t.projectId === p.id ? { ...t, projectId: undefined } : t)), // งานยังอยู่ แค่ไม่ผูกกับรายการนี้
    projects.filter((x) => x.id !== p.id),
  );
  const addTask = (t: NewTask) => {
    const task: Task = withoutEmpty({ ...t, id: uid(), end: null, priority: false, done: false });
    edit([...tasks, task]);
    setFlashId(task.id);
  };
  /** นำเข้างานจาก Google Sheet: เพิ่มเฉพาะงานใหม่ และกดย้อนกลับได้เหมือนการแก้ไขอื่น */
  const importTasks = (projectId: string, items: ImportedTask[]) => {
    const r = mergeImported(tasks, projectId, items, uid);
    if (r.added) edit(r.next);
    return { added: r.added, skipped: r.skipped, markedDone: r.markedDone };
  };
  /** ตั้งหรือลบเดดไลน์ (undefined จะไม่ถูกเก็บใน localStorage) */
  const setDue = (t: Task, due: string | null) =>
    edit(tasks.map((x) => (x.id === t.id ? { ...x, due: due ?? undefined } : x)));
  const assign = (taskId: string, projectId: string) =>
    edit(tasks.map((t) => (t.id === taskId ? { ...t, projectId, sample: undefined } : t)));
  const projectMap = new Map(projects.map((p) => [p.id, p]));

  const openCount = tasks.filter((t) => !t.done).length;

  /** เปลี่ยนหน้าจากการกดของผู้ใช้ พร้อมม่าน ส่วนการเปลี่ยนหน้าจากผู้ช่วยยังใช้ setView ตรง ๆ */
  const goTo = (v: View, before?: () => void) => {
    if (v === view) { before?.(); return; }
    runWipe(VIEW_LABEL[v], () => { before?.(); setView(v); });
  };
  const openDay = (d: string) => goTo('calendar', () => selectDay(d));
  const skipWelcome = () => { cancelWipe(); setEntered('skip'); };
  const enterDashboard = () => runWipe(VIEW_LABEL.dashboard, () => { setView('dashboard'); setEntered('enter'); });

  if (!entered) {
    return (
      <>
        <WelcomeScreen summary={todaySummary(tasks)} onEnter={enterDashboard} onSkip={skipWelcome} />
        {wipe && <PageWipe wipe={wipe} />}
      </>
    );
  }

  return (
    <ProjectsContext.Provider value={projects}>
    <div className={'poster' + (entered === 'enter' ? ' enter' : '')}>
      <PosterBackdrop />
      <TopNav view={view} openCount={openCount} aiStatus={aiStatus} onView={goTo} />

      <div className="stage">
        <main className="main">
          {view === 'dashboard' ? (
            <DashboardView
              tasks={tasks}
              projects={projects}
              projectMap={projectMap}
              flashId={flashId}
              messages={messages}
              onOpenDay={openDay}
              onView={goTo}
              onToggleDone={toggleDone}
              onDelete={remove}
              onTogglePriority={togglePriority}
              onEditTask={editTask}
            />
          ) : (
            <div className="sheet-wrap" key={view}>
              <span className="poster-script sheet-script" aria-hidden="true">{SHEET_SCRIPT[view]}</span>
              <CharacterLayer variant="peek" />
              <div className="sheet">
                <CardBoundary>
                  {view === 'settings' ? (
                    <SettingsView muted={muted} onToggleMute={toggleMute} mukiVoice={!voiceOff} onMukiVoice={setMukiVoice} voiceEngine={tts.engine} rvcVoices={tts.rvcVoices} onPreviewVoice={(t) => speak(t)} />
                  ) : view === 'projects' ? (
                    <ProjectsView
                      projects={projects}
                      tasks={tasks}
                      flashId={flashId}
                      onSaveProject={saveProject}
                      onDeleteProject={deleteProject}
                      onAddTask={addTask}
                      onAssign={assign}
                      onImportTasks={importTasks}
                      onSetDue={setDue}
                      onToggleDone={toggleDone}
                      onDelete={remove}
                      onTogglePriority={togglePriority}
              onEditTask={editTask}
                    />
                  ) : view === 'calendar' ? (
                    <CalendarView
                      tasks={tasks}
                      projects={projectMap}
                      selected={selected}
                      mode={calMode}
                      flashId={flashId}
                      onMode={changeMode}
                      onSelect={selectDay}
                      onToggleDone={toggleDone}
                      onDelete={remove}
                      onTogglePriority={togglePriority}
              onEditTask={editTask}
                    />
                  ) : (
                    <TaskListView
                      tasks={tasks}
                      onAddTask={addTask}
                      projects={projectMap}
                      flashId={flashId}
                      onOpenDay={openDay}
                      onToggleDone={toggleDone}
                      onDelete={remove}
                      onTogglePriority={togglePriority}
              onEditTask={editTask}
                    />
                  )}
                </CardBoundary>
              </div>
            </div>
          )}
          {undoStack && !undoStack.msgId && (
            <div className="toast" role="status">
              เปลี่ยนแปลงแล้ว
              <button type="button" onClick={undo}>ย้อนกลับ</button>
            </div>
          )}
          <p className="foot">
            {synced === false
              ? 'เชื่อมเซิร์ฟเวอร์ Muki ไม่ได้ ข้อมูลเก็บในเบราว์เซอร์นี้ไปก่อน แล้วจะซิงก์ให้เองเมื่อเชื่อมได้'
              : synced ? 'ข้อมูลซิงก์กับเซิร์ฟเวอร์ Muki (ใช้ร่วมกับ Discord และ Google Calendar)' : 'กำลังเชื่อมเซิร์ฟเวอร์ Muki…'}
            {' '}· การรับเสียงใช้ระบบของเบราว์เซอร์ (แนะนำ Chrome หรือ Edge) ·{' '}
            {tts.engine === 'wayu' ? (
              <>เสียงพูด: <a href="https://huggingface.co/wayu-ai/wayu-paxa-tts-edge" target="_blank" rel="noreferrer">Wayu-Paxa-TTS-Edge</a> โดย Wayu Research (CC BY-NC 4.0)</>
            ) : (
              'เสียงพูด: เสียงของเบราว์เซอร์ (เปิด npm run tts เพื่อใช้เสียง Wayu)'
            )}
          </p>
        </main>

        <CardBoundary>
          <AssistantPanel
            messages={messages}
            aiStatus={aiStatus}
            busy={busy}
            undoId={undoStack?.msgId ?? null}
            voice={{
              supported: tts.supported,
              speaking: tts.speaking,
              missingVoice: tts.missingVoice,
              muted: muted || voiceOff,
              sfxMuted: muted,
              onToggleMute: toggleMukiVoice,
              onListenStart: cancel,
            }}
            onSend={send}
            onError={onVoiceError}
            onUndo={undo}
            onClear={() => { setMessages([]); setUndo(null); cancel(); }}
          />
        </CardBoundary>
      </div>
      {wipe && <PageWipe wipe={wipe} />}
    </div>
    </ProjectsContext.Provider>
  );
}

interface Snapshot { tasks: Task[]; projects: Project[] }

/** ตัดช่องเสริมที่ว่าง (ไม่ผูกวิชา ไม่มีเดดไลน์ ฯลฯ) ออก ให้ข้อมูลที่เก็บสะอาดเหมือนเดิม */
function withoutEmpty(t: Task): Task {
  const out = { ...t } as Record<string, unknown>;
  for (const k of ['sample', 'projectId', 'due', 'category', 'color']) if (out[k] === undefined) delete out[k];
  return out as unknown as Task;
}

/** เวลาจบหลังเปลี่ยนเวลาเริ่ม: ไม่มีเวลาเริ่มก็ไม่มีเวลาจบ เดิมมีทั้งคู่ให้เลื่อนตามโดยคงระยะเวลา */
function shiftEnd(old: Task, start: number | null): number | null {
  if (start == null) return null;
  if (old.end == null) return null;
  if (old.start != null) return Math.min(start + (old.end - old.start), 24 * 60 - 1);
  return old.end > start ? old.end : null;
}

