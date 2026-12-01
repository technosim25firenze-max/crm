"use client";
import { useStickyForm } from "@/components/sticky-form";
import { useActionState } from "react";
import { Field, Input, Select } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { saveFeeSettings } from "@/lib/actions/config";
import type { ActionState } from "@/lib/actions/shared";
import type { FeeSettings } from "@/lib/marketing-fee";

export function FeeSettingsForm({ value, canEdit }: { value: FeeSettings; canEdit: boolean }) {
  const [state, action] = useActionState(saveFeeSettings, null as ActionState | null);
  const sticky = useStickyForm();
  return (
    <form {...sticky} action={action} className="space-y-3">
      <fieldset disabled={!canEdit} className="grid gap-3 sm:grid-cols-3">
        <Field label="Percentuale" error={state?.fieldErrors?.percent}><Input name="percent" type="number" min={0} max={100} step="0.5" defaultValue={value.percent} /></Field>
        <Field label="Calcolata sull'incassato"><Select name="on" defaultValue={value.on}><option value="gross">IVA inclusa</option><option value="net">IVA esclusa</option></Select></Field>
        <Field label="Anche sul catering"><Select name="catering" defaultValue={value.catering ? "yes" : "no"}><option value="yes">Sì</option><option value="no">No</option></Select></Field>
      </fieldset>
      {state?.error && <p role="alert" className="text-sm text-brand">{state.error}</p>}
      <div className="flex items-center justify-end gap-3">{state?.ok && <span role="status" className="text-sm text-success">Salvato</span>}{canEdit ? <SubmitButton>Salva</SubmitButton> : <p className="text-xs text-muted">Solo il titolare può modificarla.</p>}</div>
    </form>
  );
}
