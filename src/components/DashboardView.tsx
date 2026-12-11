import type { Task } from '../lib/tasks';
import type { NewTask } from './QuickAdd';
import type { Project } from '../lib/projects';
import { collectAlerts, greetingFor, summaryLine, todaySummary } from '../lib/dashboard';
import type { ChatMsg } from './AssistantPanel';
import type { View } from './TopNav';
import { Avatar } from './Avatar';
import { CharacterLayer, PosterDate } from './Poster';
import { FlipClock } from './FlipClock';
import { AlertsCard, CompetitionsCard, ProgressRingCard, ProjectsSummaryCard, TodayTasksCard } from './DashboardCards';

interface Props {
  tasks: Task[];
  projects: Project[];
  projectMap: Map<string, Project>;
  flashId: string | null;
  messages: ChatMsg[];
  onOpenDay: (date: string) => void;
  onView: (view: View) => void;
  onToggleDone: (task: Task, done: boolean) => void;
  onDelete: (task: Task) => void;
  onTogglePriority: (task: Task) => void;
  onEditTask: (task: Task, value: NewTask) => void;
}

export function DashboardView({ tasks, projects, projectMap, flashId, messages, onOpenDay, onView, onToggleDone, onDelete, onTogglePriority, onEditTask }: Props) {
  const summary = todaySummary(tasks);
  const alerts = collectAlerts(tasks, projects);
  const lastReply = [...messages].reverse().find((m) => m.role === 'assistant');
  const bubble = lastReply?.text ?? `${greetingFor(new Date().getHours())} ${summaryLine(summary)}`;

  return (
    <section className="dash" aria-label="แดชบอร์ด">
      <header className="hero">
        <h1 className="poster-title">Techito</h1>
        <PosterDate />
      </header>
      <span className="poster-script hero-script" aria-hidden="true">today</span>
      <FlipClock />

      <TodayTasksCard summary={summary} projects={projectMap} flashId={flashId} onOpenDay={onOpenDay} onToggleDone={onToggleDone} onDelete={onDelete} onTogglePriority={onTogglePriority} onEditTask={onEditTask} />
      <CompetitionsCard />
      <AlertsCard alerts={alerts} projects={projectMap} onOpenDay={onOpenDay} onView={onView} />
      <ProjectsSummaryCard projects={projects} tasks={tasks} onView={onView} />

      <CharacterLayer variant="stage" />

      <div className="muki-bubble">
        <Avatar size="sm" mood={lastReply?.tone === 'err' ? 'sad' : !lastReply && summary.total === 0 ? 'sleep' : 'idle'} />
        <p>{bubble}</p>
      </div>
      <ProgressRingCard summary={summary} />
    </section>
  );
}
