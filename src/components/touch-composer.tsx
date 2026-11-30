"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import { chipClass as chip, Input, Textarea } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { createTask, logTouch } from "@/lib/actions/sales";
import { addDays } from "@/lib/leads";
import { TOUCH_KINDS } from "@/lib/pipelines";
import type { ActionState } from "@/lib/actions/shared";
import { t } from "@/lib/i18n/it";

const WHEN = [["Domani", 1], ["Tra 3 giorni", 3], ["Tra 1 settimana", 7]] as const;

/** Un solo gesto dopo ogni contatto: cosa è successo + quando ricontattare (crea l'attività). ⌘/Ctrl+Invio registra. */
export function TouchComposer({ opportunityId, today }: { opportunityId: string; today: string }) {
  const [state, action] = useActionState(logTouch.bind(null, opportunityId), null as ActionState | null);
  const [follow, setFollow] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const [seen, setSeen] = useState(state);
  if (state !== seen) { setSeen(state); if (state?.ok) setFollow(""); }
  useEffect(() => { if (state?.ok) form.current?.reset(); }, [state]);
  return (
    <form ref={form} action={action} className="space-y-3">
      <div role="radiogroup" aria-label="Tipo di contatto" className="flex flex-wrap gap-1.5">
        {TOUCH_KINDS.map((k, i) => <label key={k} className={chip}><input type="radio" name="kind" value={k} defaultChecked={i === 0} className="sr-only" />{k}</label>)}
      </div>
      <Textarea name="body" placeholder={t.updates.placeholder} aria-label={t.updates.title}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); form.current?.requestSubmit(); } }} />
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-[13px] text-muted">Ricontattare:</span>
        {WHEN.map(([label, days]) => {
          const d = addDays(today, days);
          return <button key={days} type="button" aria-pressed={follow === d} onClick={() => setFollow(follow === d ? "" : d)} className={chip}>{label}</button>;
        })}
        <Input type="date" name="follow_up" value={follow} min={today} onChange={(e) => setFollow(e.target.value)} aria-label="Data del ricontatto" className="h-8 w-40 text-[13px]" />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-[13px] text-muted">Avvenuto il
          <Input name="date" type="date" defaultValue={today} max={today} className="h-8 w-40 text-[13px]" />
        </label>
        <SubmitButton size="sm">{t.updates.add}</SubmitButton>
      </div>
      {(state?.error || state?.fieldErrors) && <p role="alert" className="text-sm text-brand">{state.error ?? Object.values(state.fieldErrors!)[0]}</p>}
    </form>
  );
}

/** Nuova attività in una riga: testo, scadenza, Invio. */
export function QuickTask({ opportunityId, today }: { opportunityId: string; today: string }) {
  const [state, action] = useActionState(createTask.bind(null, `/sales/${opportunityId}`), null as ActionState | null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state?.ok) form.current?.reset(); }, [state]);
  return (
    <form ref={form} action={action} className="flex flex-wrap gap-2">
      <input type="hidden" name="opportunity_id" value={opportunityId} />
      <Input name="title" required placeholder="Es. Inviare preventivo" aria-label={t.tasks.titleField} className="h-9 min-w-0 flex-1 basis-40" />
      <Input name="due_date" type="date" defaultValue={today} aria-label={t.tasks.due} className="h-9 w-40" />
      <SubmitButton size="sm" variant="secondary">{t.common.add}</SubmitButton>
      {(state?.error || state?.fieldErrors) && <p role="alert" className="w-full text-xs text-brand">{state.error ?? Object.values(state.fieldErrors!)[0]}</p>}
    </form>
  );
}
