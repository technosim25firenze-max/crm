"use client";
import { useStickyForm } from "@/components/sticky-form";
import { DateInput } from "@/components/date-input";
import { useActionState, useEffect, useOptimistic, useState, useTransition } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Check } from "lucide-react";
import { Modal } from "@/components/ui/dialog";
import { Field, Input, Select, FieldGroup } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { ContactPicker } from "@/components/contact-picker";
import { createTask, toggleTask, updateTask } from "@/lib/actions/sales";
import { t } from "@/lib/i18n/it";
import type { ActionState } from "@/lib/actions/shared";
import type { TaskItem } from "@/components/task-list";

type Team = { id: string; name: string }[];

function Fields({ team, task, me, errors }: { team: Team; task?: TaskItem; me?: string; errors: Record<string, string> }) {
  return (
    <>
      <Field label={t.tasks.titleField} error={errors.title}><Input name="title" autoFocus required defaultValue={task?.title} placeholder="Es. Richiamare per il preventivo" /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t.tasks.due} error={errors.due_date}><DateInput name="due_date" defaultValue={task?.due_date ?? ""} /></Field>
        {team.length > 1 && (
          <Field label={t.tasks.assignee}><Select name="assigned_to" defaultValue={task?.assigned_to ?? me}>{team.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
        )}
      </div>
    </>
  );
}

function Form({ team, me, task, path, onDone }: { team: Team; me?: string; task?: TaskItem; path: string; onDone: () => void }) {
  const [state, action] = useActionState(task ? updateTask.bind(null, task.id, path) : createTask.bind(null, path), null as ActionState | null);
  const sticky = useStickyForm();
  useEffect(() => { if (state?.ok) onDone(); }, [state, onDone]);
  return (
    <form {...sticky} action={action} className="space-y-4">
      <Fields team={team} task={task} me={me} errors={state?.fieldErrors ?? {}} />
      {!task && <FieldGroup label="Cliente (facoltativo)"><ContactPicker /></FieldGroup>}
      {state?.error && <p role="alert" className="text-sm text-brand">{state.error}</p>}
      <div className="flex justify-end"><SubmitButton>{t.common.save}</SubmitButton></div>
    </form>
  );
}

export const NewTaskButton = ({ revalidate, team, me, variant = "primary", menu }: { revalidate: string; team: Team; me: string; variant?: "primary" | "secondary"; menu?: boolean }) => (
  <Modal trigger={t.tasks.new} title={t.tasks.new} variant={variant} menu={menu}>{(close) => <Form path={revalidate} team={team} me={me} onDone={close} />}</Modal>
);

/** Il testo dell'attività è il pulsante che la modifica. */
export function EditTaskButton({ task, path, team }: { task: TaskItem; path: string; team: Team }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger title={t.common.edit} className={`block max-w-full truncate text-left hover:underline ${task.done_at ? "text-muted line-through" : "font-medium"}`}>{task.title}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40 [animation:fade-in_var(--duration)_ease-out]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-modal border border-border bg-popover p-6 shadow-pop [animation:pop-in_220ms_var(--ease-out)]">
          <Dialog.Title className="mb-4 text-lg font-semibold">Modifica attività</Dialog.Title>
          <Dialog.Description className="sr-only">{task.title}</Dialog.Description>
          <Form task={task} path={path} team={team} onDone={() => setOpen(false)} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Spunta immediata: si vede subito, il salvataggio segue. */
export function TaskCheck({ id, done, path }: { id: string; done: boolean; path: string }) {
  const [shown, setShown] = useOptimistic(done);
  const [, start] = useTransition();
  const label = shown ? t.tasks.reopen : t.tasks.complete;
  return (
    <button type="button" aria-label={label} title={label} aria-pressed={shown} onClick={() => start(async () => { setShown(!shown); await toggleTask(id, !shown, path); })}
      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${shown ? "border-success bg-success text-background" : "border-muted/40 hover:border-foreground"}`}>
      {shown && <Check size={12} />}
    </button>
  );
}
