"use client";
import { useStickyForm } from "@/components/sticky-form";
import { DateTimeInput } from "@/components/date-input";
import { useActionState, useEffect, useState } from "react";
import { MoneyVat } from "@/components/money-vat";
import { Modal } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea, type ButtonVariant, FieldGroup } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { ContactPicker, type NewContactSeed } from "@/components/contact-picker";
import { createManualBooking, createContactFromBooking, linkToContact, updateManualBooking } from "@/lib/actions/bookings";
import { toRomeLocalInput } from "@/lib/format";
import { t } from "@/lib/i18n/it";
import type { ActionState } from "@/lib/actions/shared";

export interface BookingDefaults {
  id: string; service_name: string | null; resource_name: string | null; starts_local: string; duration: number; participants: number | null;
  total: string; total_vat?: string; status: string; notes: string | null; staff_notes: string | null;
}
interface Props { resources: string[]; canPay: boolean; preset?: { id: string; name: string } | null; def?: BookingDefaults }

const DURATIONS = [15, 30, 60, 90, 120];

function BookingForm({ resources, canPay, preset, def, onDone }: Props & { onDone: () => void }) {
  const action = def ? updateManualBooking.bind(null, def.id) : createManualBooking;
  const [state, formAction] = useActionState(action, null as ActionState | null);
  const sticky = useStickyForm();
  const [now] = useState(() => toRomeLocalInput());
  const [duration, setDuration] = useState(String(def?.duration ?? 60));
  useEffect(() => { if (state?.ok) onDone(); }, [state, onDone]);
  const e = state?.fieldErrors ?? {};
  return (
    <form {...sticky} action={formAction} className="space-y-4">
      {!def && <FieldGroup label={t.sales.contact} error={e.contact_id}><ContactPicker initial={preset} allowCreate /></FieldGroup>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Quando" error={e.starts_at}><DateTimeInput name="starts_at" defaultValue={def?.starts_local ?? now} required /></Field>
        <Field label={t.bookingsPage.duration} error={e.duration}>
          <Input name="duration" inputMode="numeric" list="durations" value={duration} onChange={(ev) => setDuration(ev.target.value)} />
          <datalist id="durations">{DURATIONS.map((d) => <option key={d} value={d} />)}</datalist>
        </Field>
        <Field label={t.bookingsPage.participants} error={e.participants}><Input name="participants" inputMode="numeric" defaultValue={def?.participants ?? "1"} /></Field>
        <Field label={t.bookingsPage.resourceField}>
          <Input name="resource_name" list="res-list" defaultValue={def?.resource_name ?? ""} placeholder="Facoltativo" />
          <datalist id="res-list">{resources.map((r) => <option key={r} value={r} />)}</datalist>
        </Field>
        <MoneyVat className="sm:col-span-2" name="total" label="Prezzo" net={def?.total} vat={def?.total_vat} error={e.total} />
        {!def && canPay && <MoneyVat className="sm:col-span-2" name="paid" label="Pagato ora (lascia vuoto se non ancora)" error={e.paid} />}
        {!def && canPay && (
          <Field label={t.finance.method} error={e.method}>
            <Select name="method" defaultValue="card_pos">{(["card_pos", "cash", "bank_transfer", "gift_card", "other"] as const).map((m) => <option key={m} value={m}>{t.finance.methods[m]}</option>)}</Select>
          </Field>
        )}
        <Field label={t.bookingsPage.statusField}>
          <Select name="status" defaultValue={def?.status ?? "confirmed"}>{(["confirmed", "completed", "pending", "no_show"] as const).map((s) => <option key={s} value={s}>{t.bookingStatus[s]}</option>)}</Select>
        </Field>
        <Field label="Servizio"><Input name="service_name" defaultValue={def?.service_name ?? ""} placeholder="Es. Sessione 1h" /></Field>
        <Field label="Note" className="sm:col-span-2"><Textarea name="staff_notes" defaultValue={def?.staff_notes ?? ""} /></Field>
        <input type="hidden" name="notes" value={def?.notes ?? ""} />
      </div>
      {state?.warning && (
        <div className="rounded-control border border-warning/30 bg-warning-soft p-3 text-sm"><p>{state.warning}</p><input type="hidden" name="confirm" value="1" /></div>
      )}
      {state?.error && <p role="alert" className="text-sm text-brand">{state.error}</p>}
      <div className="flex justify-end"><SubmitButton>{state?.warning ? t.bookingsPage.saveAnyway : t.common.save}</SubmitButton></div>
    </form>
  );
}

export const NewBookingButton = ({ variant, menu, ...p }: Props & { variant?: ButtonVariant; menu?: boolean }) => (
  <Modal trigger={t.bookingsPage.new} title={t.bookingsPage.new} variant={variant} menu={menu}>{(close) => <BookingForm {...p} onDone={close} />}</Modal>
);
export const EditBookingButton = (p: Props & { menu?: boolean }) => (
  <Modal trigger={t.common.edit} title={t.bookingsPage.edit} variant="secondary" menu={p.menu}>{(close) => <BookingForm {...p} onDone={close} />}</Modal>
);

// ---------------------------------------------------------------- collegamento a contatto
function LinkForm({ entity, id, suggest, seed, onDone }: { entity: "booking" | "payment"; id: string; suggest?: string; seed?: NewContactSeed; onDone: () => void }) {
  const [state, action] = useActionState(linkToContact.bind(null, entity, id), null as ActionState | null);
  const sticky = useStickyForm();
  useEffect(() => { if (state?.ok) onDone(); }, [state, onDone]);
  return (
    <form {...sticky} action={action} className="space-y-4">
      <FieldGroup label={t.sales.contact} error={state?.fieldErrors?.contact_id}><ContactPicker allowCreate suggest={suggest} seed={seed} /></FieldGroup>
      {state?.error && <p role="alert" className="text-sm text-brand">{state.error}</p>}
      <div className="flex justify-end"><SubmitButton>{t.common.save}</SubmitButton></div>
    </form>
  );
}

/** "Collega a un cliente": cerca tra i clienti (precompilato con i dati della prenotazione) o crea il cliente al volo. */
export const LinkContactButton = ({ entity = "booking", id, suggest, seed, label, variant = "secondary" }: { entity?: "booking" | "payment"; id: string; suggest?: string; seed?: NewContactSeed; label?: string; variant?: ButtonVariant }) => (
  <Modal trigger={label ?? t.contacts.link} title={t.contacts.linkTitle} description={t.contacts.linkHint} variant={variant} size="sm">
    {(close) => <LinkForm entity={entity} id={id} suggest={suggest} seed={seed} onDone={close} />}
  </Modal>
);

export function CreateFromBookingButton({ bookingId }: { bookingId: string }) {
  return <form action={createContactFromBooking.bind(null, bookingId)}><SubmitButton size="sm" variant="ghost">{t.contacts.createFromData}</SubmitButton></form>;
}
