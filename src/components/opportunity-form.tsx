"use client";
import { useStickyForm } from "@/components/sticky-form";
import { DateInput } from "@/components/date-input";
import { useActionState, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useNav } from "@/components/nav-provider";
import { Modal } from "@/components/ui/dialog";
import { chipClass, Field, FieldGroup, FormFooter, FormSection, Input, MoreFields, Select } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { ContactPicker } from "@/components/contact-picker";
import { MoneyVat } from "@/components/money-vat";
import { centsToField, splitStored } from "@/lib/money";
import { CHANNELS } from "@/lib/channels";
import { CompanyPicker } from "@/components/company-picker";
import { createOpportunity, listLeadOptions, updateOpportunity } from "@/lib/actions/sales";
import { t } from "@/lib/i18n/it";
import { humanizeKey } from "@/lib/format";
import { parseKind, type OppKind } from "@/lib/pipelines";
import { normalizeSource, SOURCE_CHOICES } from "@/lib/sources";
import type { ActionState } from "@/lib/actions/shared";

export interface OppDefaults {
  id: string; name: string; kind: OppKind; contact?: { id: string; name: string } | null; company_id: string | null;
  value_cents: number | null; vat_cents?: number | null; attendees: number | null; event_date: string | null; event_type: string | null; source: string;
  channel: string | null; location: string | null; catering_mode: string; catering_cents: number | null;
}

const NEW = "__new__";

type Options = Awaited<ReturnType<typeof listLeadOptions>>;
let cached: Options | null = null;

/** Menu del modulo: subito quelli già visti, intanto si aggiornano. */
function useLeadOptions() {
  const [options, setOptions] = useState<Options | null>(cached);
  useEffect(() => { listLeadOptions().then((r) => { cached = r; setOptions(r); }); }, []);
  return options;
}

/** Tipo di evento: menu con i tipi già usati + possibilità di scriverne uno nuovo. Invia `event_type`. */
function EventTypeField({ types: used, initial, error }: { types: string[]; initial?: string | null; error?: string }) {
  const types = [...new Set([...(initial ? [initial] : []), ...used])].sort((a, b) => a.localeCompare(b));
  const [value, setValue] = useState(initial ?? "");
  const [custom, setCustom] = useState(false);
  return (
    <Field label={t.sales.eventType} error={error}>
      {custom ? (
        <div className="flex gap-2">
          <Input name="event_type" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Es. Compleanno, Torneo…" autoFocus />
          <button type="button" onClick={() => { setCustom(false); setValue(initial ?? ""); }} className="shrink-0 text-xs text-muted hover:text-foreground">{t.common.cancel}</button>
        </div>
      ) : (
        <Select name="event_type" value={value} onChange={(e) => { if (e.target.value === NEW) { setValue(""); setCustom(true); } else setValue(e.target.value); }}>
          <option value="">—</option>
          {types.map((v) => <option key={v} value={v}>{humanizeKey(v) ?? v}</option>)}
          <option value={NEW}>{t.sales.newType}</option>
        </Select>
      )}
    </Field>
  );
}

/** Fase iniziale (solo in creazione): parte da "Da contattare", ma si può scegliere qualunque fase. Invia `stage_id`. */
function StageField({ kind, stages, initial }: { kind: OppKind; stages: { id: string; name: string }[]; initial?: string }) {
  if (!stages.length) return null;
  return (
    <Field label={t.sales.initialStage}>
      <Select key={kind} name="stage_id" defaultValue={stages.some((s) => s.id === initial) ? initial : stages[0].id}>{stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
    </Field>
  );
}

function Form({ action, companies, def, preset, onDone, defaultKind = "event", stageId }: {
  stageId?: string;
  action: (p: ActionState | null, fd: FormData) => Promise<ActionState>; companies: { id: string; name: string }[]; def?: OppDefaults; preset?: { id: string; name: string } | null; onDone: () => void; defaultKind?: OppKind;
}) {
  const [state, formAction] = useActionState(action, null);
  const sticky = useStickyForm();
  const [kind, setKind] = useState<OppKind>(def?.kind ?? defaultKind);
  const router = useRouter();
  const nav = useNav();
  const onBoard = usePathname() === "/sales";
  // Un lead creato altrove si apre subito; dalla pagina Lead si resta sulla bacheca, dove compare.
  const opened = useRef(false);
  useEffect(() => {
    if (!state?.ok || opened.current) return;
    opened.current = true;
    onDone();
    if (!def && !onBoard && state.id) { if (nav) nav.go(`/sales/${state.id}`); else router.push(`/sales/${state.id}`); }
  }, [state, onDone, def, nav, router, onBoard]);
  const e = state?.fieldErrors ?? {};
  const [catering, setCatering] = useState(def?.catering_mode ?? "none");
  const options = useLeadOptions();
  return (
    <form {...sticky} action={formAction} className="space-y-4">
      <FormSection title="Cliente">
        <FieldGroup label={t.sales.contact} error={e.contact_id} className="sm:col-span-2"><ContactPicker initial={def?.contact ?? preset} allowCreate={!def} /></FieldGroup>
        <FieldGroup label={`${t.sales.company} (facoltativa)`} className="sm:col-span-2"><CompanyPicker initial={def?.company_id ? { id: def.company_id, name: companies.find((c) => c.id === def.company_id)?.name ?? "Azienda collegata" } : null} /></FieldGroup>
        <FieldGroup label="Come ci ha contattato" className="sm:col-span-2">
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(CHANNELS).map(([k, l]) => <label key={k} className={chipClass}><input type="radio" name="channel" value={k} defaultChecked={def?.channel === k} className="sr-only" />{l}</label>)}
          </div>
        </FieldGroup>
      </FormSection>
      <FormSection title="Evento">
        <EventTypeField types={options?.types ?? []} initial={def?.event_type} error={e.event_type} />
        <Field label={t.sales.kind}>
          <Select name="kind" value={kind} onChange={(e) => setKind(parseKind(e.target.value))}>
            {(Object.keys(t.sales.kinds) as OppKind[]).map((k) => <option key={k} value={k}>{t.sales.kinds[k]}</option>)}
          </Select>
        </Field>
        <Field label={t.sales.eventDate} error={e.event_date}><DateInput name="event_date" defaultValue={def?.event_date ?? ""} /></Field>
        <Field label={t.sales.attendees} error={e.attendees}><Input name="attendees" inputMode="numeric" defaultValue={def?.attendees ?? ""} /></Field>
        {!def && <StageField kind={kind} stages={options?.stages[kind] ?? []} initial={stageId} />}
        <MoneyVat className="sm:col-span-2" name="expected_value" label={t.sales.value}
          flat net={splitStored(def?.value_cents, def?.vat_cents).net} vat={splitStored(def?.value_cents, def?.vat_cents).vat} error={e.expected_value} />
      </FormSection>
      <MoreFields open={!!def || !!(e.source || e.catering || e.name)}>
        <Field label={t.sales.sourceLabel} error={e.source}>
          <Select name="source" defaultValue={def ? normalizeSource(def.source) : ""}>
            {!def && <option value="">Come il contatto</option>}
            {SOURCE_CHOICES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </Select>
        </Field>
        <Field label="Luogo (vuoto = in sede)"><Input name="location" defaultValue={def?.location ?? ""} placeholder="Es. Villa Medicea, Firenze" /></Field>
        <Field label="Catering">
          <Select name="catering_mode" value={catering} onChange={(ev) => setCatering(ev.target.value)}>
            <option value="none">Nessuno</option><option value="included">Incluso nel valore</option><option value="separate">Preventivato a parte</option>
          </Select>
        </Field>
        {catering !== "none" ? (
          <Field label={catering === "separate" ? "Catering (IVA inclusa)" : "di cui catering (facoltativo)"} error={e.catering}>
            <Input name="catering" inputMode="decimal" placeholder="0,00" defaultValue={centsToField(def?.catering_cents)} />
          </Field>
        ) : <span className="hidden sm:block" />}
        <Field label={t.sales.name} error={e.name} className="sm:col-span-2"><Input name="name" defaultValue={def?.name} placeholder="Automatico" /></Field>
      </MoreFields>
      {state?.error && <p role="alert" className="text-sm text-brand">{state.error}</p>}
      <FormFooter><SubmitButton>{t.common.save}</SubmitButton></FormFooter>
    </form>
  );
}

export const NewOpportunityButton = ({ companies, preset, variant, kind, menu }: { menu?: boolean; kind?: OppKind; companies: { id: string; name: string }[]; preset?: { id: string; name: string } | null; variant?: "primary" | "secondary" }) => (
  <Modal trigger={t.sales.newOpp} title={t.sales.newOpp} variant={variant} menu={menu}>
    {(close) => <Form action={createOpportunity} companies={companies} preset={preset} defaultKind={kind} onDone={close} />}
  </Modal>
);

/** Nuovo lead dalla bacheca, già nella fase della colonna scelta (`stageId` null = chiuso). */
export const NewLeadInStage = ({ stageId, stageName, kind, onClose }: { stageId: string | null; stageName?: string; kind: OppKind; onClose: () => void }) => (
  <Modal open={stageId != null} onOpenChange={(open) => { if (!open) onClose(); }} title={stageName ? `${t.sales.newOpp} · ${stageName}` : t.sales.newOpp}>
    <Form action={createOpportunity} companies={[]} defaultKind={kind} stageId={stageId ?? undefined} onDone={onClose} />
  </Modal>
);

export const EditOpportunityButton = ({ def, companies, menu }: { def: OppDefaults; companies: { id: string; name: string }[]; menu?: boolean }) => (
  <Modal trigger={t.common.edit} variant="secondary" title={t.common.edit} menu={menu}>
    {(close) => <Form action={updateOpportunity.bind(null, def.id)} companies={companies} def={def} onDone={close} />}
  </Modal>
);
