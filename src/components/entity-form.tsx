"use client";
import { useStickyForm } from "@/components/sticky-form";
import { DateInput } from "@/components/date-input";
import { useActionState, useEffect } from "react";
import Link from "@/components/nav-link";
import { Field, FieldGroup, FormFooter, FormSection, Input, MoreFields, Select, Textarea } from "@/components/ui";
import { CompanyPicker } from "@/components/company-picker";
import { romeDayKey } from "@/lib/format";
import { SubmitButton } from "@/components/submit-button";
import { t } from "@/lib/i18n/it";
import { normalizeSource, SOURCE_CHOICES } from "@/lib/sources";
import type { ActionState } from "@/lib/actions/shared";
import type { Company, Contact } from "@/lib/types";

type Action = (prev: ActionState | null, fd: FormData) => Promise<ActionState>;

function Errors({ state }: { state: ActionState | null }) {
  return state?.error ? <p role="alert" className="text-sm text-brand">{state.error}</p> : null;
}

/** Cliente: solo ciò che serve per contattarlo e fargli offerte. */
export function ContactForm({ action, contact, onDone }: { action: Action; contact?: Contact; onDone?: () => void }) {
  const [state, formAction] = useActionState(action, null);
  const sticky = useStickyForm();
  useEffect(() => { if (state?.ok) onDone?.(); }, [state, onDone]);
  const err = state?.fieldErrors ?? {};
  const v = (k: keyof Contact) => (contact?.[k] as string | null | undefined) ?? "";
  const today = romeDayKey(new Date());

  return (
    <form {...sticky} action={formAction} className="space-y-4">
      <FormSection title="Contatto">
        <Field label={t.contacts.firstName} error={err.first_name}><Input name="first_name" defaultValue={v("first_name")} autoFocus /></Field>
        <Field label={t.contacts.lastName} error={err.last_name}><Input name="last_name" defaultValue={v("last_name")} /></Field>
        <Field label={t.contacts.phone} error={err.phone}><Input name="phone" type="tel" defaultValue={v("phone")} /></Field>
        <Field label={t.contacts.email} error={err.email}><Input name="email" type="email" defaultValue={v("email")} /></Field>
        {!contact && <FieldGroup label="Azienda (facoltativa)" className="sm:col-span-2"><CompanyPicker /></FieldGroup>}
      </FormSection>
      <FormSection title="Dettagli">
        <Field label={t.contacts.source}>
          <Select name="source" defaultValue={normalizeSource(contact?.source)}>{SOURCE_CHOICES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</Select>
        </Field>
        <Field label={t.contacts.kind}>
          <Select name="kind" defaultValue={contact?.kind ?? "b2c"}>{Object.entries(t.kinds).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
        </Field>
        {!contact && <Field label="Data di creazione" error={err.created_on}><DateInput name="created_on" defaultValue={today} max={today} /></Field>}
        {!contact && <Field label="Ultimo contatto (vuoto = creazione)" error={err.last_contact_on}><DateInput name="last_contact_on" max={today} /></Field>}
        <Field label="Compleanno" error={err.birthday}><DateInput name="birthday" defaultValue={v("birthday")} /></Field>
        <Field label="Preferenze" className="sm:col-span-2"><Textarea name="sim_preferences" rows={2} placeholder="Auto, piste, giorni preferiti, allergie per il catering…" defaultValue={v("sim_preferences")} /></Field>
        {!contact && <Field label={t.contacts.note} error={err.note} className="sm:col-span-2"><Textarea name="note" rows={2} /></Field>}
        {!contact && <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="marketing" className="h-4 w-4 accent-brand" />Ha accettato di ricevere offerte (email e WhatsApp)</label>}
      </FormSection>

      {state?.duplicates && (
        <div className="rounded-control border border-warning/30 bg-warning-soft p-3 text-sm">
          <p className="font-medium">{t.contacts.duplicateTitle}</p>
          <p className="mt-1 text-muted">{t.contacts.duplicateBody}</p>
          <ul className="mt-2 space-y-1">
            {state.duplicates.map((d) => (
              <li key={d.id}><Link className="font-medium underline" href={`/contacts/${d.id}`} target="_blank">{d.display_name}</Link>
                <span className="text-muted"> {[d.email, d.phone].filter(Boolean).join(" · ")}</span></li>
            ))}
          </ul>
          <input type="hidden" name="confirm" value="1" />
        </div>
      )}
      <Errors state={state} />
      <FormFooter>
        <SubmitButton>{state?.duplicates ? t.contacts.createAnyway : t.common.save}</SubmitButton>
      </FormFooter>
    </form>
  );
}

export function CompanyForm({ action, company, onDone }: { action: Action; company?: Company; onDone?: () => void }) {
  const [state, formAction] = useActionState(action, null);
  const sticky = useStickyForm();
  useEffect(() => { if (state?.ok) onDone?.(); }, [state, onDone]);
  const err = state?.fieldErrors ?? {};
  const v = (k: keyof Company) => (company?.[k] as string | null | undefined) ?? "";
  return (
    <form {...sticky} action={formAction} className="space-y-4">
      <Field label={t.company.name} error={err.name}><Input name="name" defaultValue={v("name")} autoFocus /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t.company.phone}><Input name="phone" type="tel" defaultValue={v("phone")} /></Field>
        <Field label={t.company.email} error={err.email}><Input name="email" type="email" defaultValue={v("email")} /></Field>
      </div>
      <MoreFields open={!!company || !!err.website}>
        <Field label={t.company.vat}><Input name="vat_number" defaultValue={v("vat_number")} /></Field>
        <Field label={t.company.industry}><Input name="industry" defaultValue={v("industry")} /></Field>
        <Field label={t.company.address}><Input name="address" defaultValue={v("address")} /></Field>
        <Field label={t.company.city}><Input name="city" defaultValue={v("city")} /></Field>
        <Field label={t.company.website} error={err.website} className="sm:col-span-2"><Input name="website" placeholder="https://" defaultValue={v("website")} /></Field>
      </MoreFields>
      <Errors state={state} />
      <FormFooter><SubmitButton>{t.common.save}</SubmitButton></FormFooter>
    </form>
  );
}

