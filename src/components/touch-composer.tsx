"use client";
import { useStickyForm } from "@/components/sticky-form";
import { DateInput } from "@/components/date-input";
import { useActionState, useState } from "react";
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
  const sticky = useStickyForm(state, true);
  const [seen, setSeen] = useState(state);
  if (state !== seen) { setSeen(state); if (state?.ok) setFollow(""); }
  return (
    <form {...sticky} action={action} className="space-y-3">
      <div role="radiogroup" aria-label="Tipo di contatto" className="flex flex-wrap gap-1.5">
        {TOUCH_KINDS.map((k, i) => <label key={k} className={chip}><input type="radio" name="kind" value={k} defaultChecked={i === 0} className="sr-only" />{k}</label>)}
      </div>
      <Textarea name="body" placeholder={t.updates.placeholder} aria-label={t.updates.title}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); sticky.ref.current?.requestSubmit(); } }} />
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-[13px] text-muted">Ricontattare:</span>
        <WhenChips today={today} value={follow} onChange={setFollow} />
        <DateInput name="follow_up" value={follow} min={today} onChange={setFollow} aria-label="Data del ricontatto" className="h-8 w-40 text-[13px]" />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-[13px] text-muted">Avvenuto il
          <DateInput name="date" defaultValue={today} max={today} className="h-8 w-40 text-[13px]" />
        </label>
        <SubmitButton size="sm">{t.updates.add}</SubmitButton>
      </div>
      {(state?.error || state?.fieldErrors) && <p role="alert" className="text-sm text-brand">{state.error ?? Object.values(state.fieldErrors!)[0]}</p>}
    </form>
  );
}

/** Scelte rapide della scadenza; un secondo clic le toglie. */
function WhenChips({ today, value, onChange }: { today: string; value: string; onChange: (iso: string) => void }) {
  return WHEN.map(([label, days]) => {
    const d = addDays(today, days);
    return <button key={days} type="button" aria-pressed={value === d} onClick={() => onChange(value === d ? "" : d)} className={chip}>{label}</button>;
  });
}

/** Nuova attività: cosa fare e per quando (scelta rapida o calendario). */
export function QuickTask({ opportunityId, today }: { opportunityId: string; today: string }) {
  const [state, action] = useActionState(createTask.bind(null, `/sales/${opportunityId}`), null as ActionState | null);
  const sticky = useStickyForm(state, true);
  const [due, setDue] = useState(today);
  const [seen, setSeen] = useState(state);
  if (state !== seen) { setSeen(state); if (state?.ok) setDue(today); }
  return (
    <form {...sticky} action={action} className="flex flex-wrap gap-2">
      <input type="hidden" name="opportunity_id" value={opportunityId} />
      <Input name="title" required placeholder="Es. Inviare preventivo" aria-label={t.tasks.titleField} className="h-9 min-w-0 flex-1 basis-40" />
      <SubmitButton size="sm" variant="secondary">{t.common.add}</SubmitButton>
      <div className="flex w-full flex-wrap items-center gap-1.5">
        <WhenChips today={today} value={due} onChange={setDue} />
        <DateInput name="due_date" value={due} onChange={setDue} aria-label={t.tasks.due} className="h-8 w-40 text-[13px]" />
      </div>
      {(state?.error || state?.fieldErrors) && <p role="alert" className="w-full text-xs text-brand">{state.error ?? Object.values(state.fieldErrors!)[0]}</p>}
    </form>
  );
}
