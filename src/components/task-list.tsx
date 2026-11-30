import Link from "@/components/nav-link";
import { Trash2 } from "lucide-react";
import { Badge, Card, EmptyState } from "@/components/ui";
import { TaskCheck, EditTaskButton } from "@/components/tasks";
import { deleteTask } from "@/lib/actions/sales";
import { formatDate, romeDayKey } from "@/lib/format";
import { relativeDay } from "@/lib/leads";
import { t } from "@/lib/i18n/it";

export interface TaskItem {
  id: string; title: string; due_date: string | null; priority: string; done_at: string | null; assigned_to?: string | null; assigned_name?: string;
  link?: { href: string; label: string } | null;
}

function Row({ task, path, today, team }: { task: TaskItem; path: string; today: string; team: { id: string; name: string }[] }) {
  const overdue = !task.done_at && task.due_date && task.due_date < today;
  return (
    <li className="flex items-center gap-3 px-4 py-2.5 text-sm">
      <TaskCheck id={task.id} done={!!task.done_at} path={path} />
      <div className="min-w-0 flex-1">
        <EditTaskButton task={task} path={path} team={team} />
        {(task.assigned_name || task.link) && (
          <p className="truncate text-xs text-muted">
            {task.link && <Link href={task.link.href} className="font-medium text-foreground/80 hover:underline">{task.link.label}</Link>}{task.link && task.assigned_name && " · "}{task.assigned_name}
          </p>
        )}
      </div>
      {task.priority === "high" && !task.done_at && <Badge tone="warning">{t.tasks.priorities.high}</Badge>}
      {task.due_date && <span title={formatDate(task.due_date)} className={`shrink-0 text-xs ${overdue ? "font-medium text-brand" : "text-muted"}`}>{relativeDay(task.due_date, today)}</span>}
      <form action={deleteTask.bind(null, task.id, path)}>
        <button aria-label={t.common.delete} className="rounded-control p-1.5 text-muted hover:bg-hover hover:text-brand"><Trash2 size={14} /></button>
      </form>
    </li>
  );
}

/** Elenco attività raggruppato: in ritardo, oggi, in programma, senza scadenza, completate. Un clic sul testo la modifica. */
export function TaskList({ tasks, path, team = [], empty = true }: { tasks: TaskItem[]; path: string; team?: { id: string; name: string }[]; empty?: boolean }) {
  if (!tasks.length) return empty ? <Card><EmptyState title={t.tasks.empty} hint={t.tasks.emptyHint} /></Card> : null;
  const today = romeDayKey(new Date());
  const open = tasks.filter((x) => !x.done_at);
  const groups: [string, TaskItem[]][] = [
    [t.tasks.overdue, open.filter((x) => x.due_date && x.due_date < today)],
    [t.tasks.today, open.filter((x) => x.due_date === today)],
    [t.tasks.upcoming, open.filter((x) => x.due_date && x.due_date > today)],
    [t.tasks.noDate, open.filter((x) => !x.due_date)],
    [t.tasks.done, tasks.filter((x) => x.done_at).slice(0, 20)],
  ];
  return (
    <Card className="overflow-hidden">
      {groups.filter(([, g]) => g.length).map(([label, g]) => (
        <section key={label} className="border-b border-border last:border-0">
          <h3 className="bg-subtle px-4 py-1.5 text-xs font-semibold text-muted">{label} <span className="font-normal">({g.length})</span></h3>
          <ul className="divide-y divide-border">{g.map((x) => <Row key={x.id} task={x} path={path} today={today} team={team} />)}</ul>
        </section>
      ))}
    </Card>
  );
}
