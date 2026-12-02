"use client";
import { useStickyForm } from "@/components/sticky-form";
import { DateInput, DateTimeInput } from "@/components/date-input";
import { useActionState, useEffect, useState } from "react";
import { Modal } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea, FieldGroup } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { MoneyVat } from "@/components/money-vat";
import { DEFAULT_VAT_RATE, parseEuro, splitStored, vatSplit } from "@/lib/money";
import { ContactPicker } from "@/components/contact-picker";
import { addMetaSpend, deletePayment, recordPayment, recordRefund, saveExpense, updatePayment } from "@/lib/actions/finance";
import { lastMonths } from "@/lib/finance";
import { formatEuro, monthName, toRomeLocalInput } from "@/lib/format";
import { Pencil, Trash2 } from "lucide-react";
import { t } from "@/lib/i18n/it";
import type { ActionState } from "@/lib/actions/shared";

export type EventOption = { id: string; label: string };
export interface PaymentPreset { contact?: { id: string; name: string } | null; opportunity_id?: string; booking_id?: string; amount?: string }
const METHODS = ["cash", "card_pos", "bank_transfer", "gift_card", "other"] as const;
const RATES = [22, 10, 0] as const;

function PaymentForm({ preset, events = [], onDone }: { preset?: PaymentPreset; events?: EventOption[]; onDone: () => void }) {
  const [state, action] = useActionState(recordPayment, null as ActionState | null);
  const sticky = useStickyForm();
  const [rate, setRate] = useState<number>(DEFAULT_VAT_RATE);
  const amount = preset?.amount ? parseEuro(preset.amount) : null;
  const presetSplit = amount != null ? splitStored(amount, vatSplit(amount, DEFAULT_VAT_RATE).vat) : null;
  const [now] = useState(() => toRomeLocalInput());
  const linked = !!(preset?.opportunity_id || preset?.booking_id);
  useEffect(() => { if (state?.ok) onDone(); }, [state, onDone]);
  const e = state?.fieldErrors ?? {};
  return (
    <form {...sticky} action={action} className="space-y-4">
      {preset?.opportunity_id && <input type="hidden" name="opportunity_id" value={preset.opportunity_id} />}
      {preset?.booking_id && <input type="hidden" name="booking_id" value={preset.booking_id} />}
      <MoneyVat key={rate} name="amount" label={t.finance.amount.replace(" (€)", "")} rate={rate} net={presetSplit?.net} vat={presetSplit?.vat} error={e.amount} autoFocus required />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t.finance.method}><Select name="method" defaultValue="card_pos">{METHODS.map((m) => <option key={m} value={m}>{t.finance.methods[m]}</option>)}</Select></Field>
        <Field label="Aliquota IVA"><Select value={rate} onChange={(ev) => setRate(Number(ev.target.value))}>{RATES.map((r) => <option key={r} value={r}>{r}%</option>)}</Select></Field>
        <Field label={t.finance.paidAt} error={e.paid_at}><DateTimeInput name="paid_at" defaultValue={now} /></Field>
        <Field label="Nota (facoltativa)"><Input name="reference" placeholder="Es. acconto, saldo" /></Field>
        {!linked && events.length > 0 && (
          <Field label={t.finance.event} className="sm:col-span-2">
            <Select name="opportunity_id" defaultValue=""><option value="">Nessun evento</option>{events.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</Select>
          </Field>
        )}
        <FieldGroup label={t.finance.contact} className="sm:col-span-2"><ContactPicker initial={preset?.contact} /></FieldGroup>
      </div>
      {state?.warning && (
        <div className="rounded-control border border-warning/30 bg-warning-soft p-3 text-sm">
          <p className="font-medium">{t.finance.duplicateTitle}</p><p className="mt-1 text-muted">{state.warning}</p>
          <input type="hidden" name="confirm" value="1" />
        </div>
      )}
      {state?.error && <p role="alert" className="text-sm text-brand">{state.error}</p>}
      <div className="flex justify-end"><SubmitButton>{state?.warning ? t.finance.registerAnyway : t.common.save}</SubmitButton></div>
    </form>
  );
}

export const RecordPaymentButton = ({ preset, events, variant = "primary", label, menu }: {
  menu?: boolean; preset?: PaymentPreset; events?: EventOption[]; variant?: "primary" | "secondary"; label?: string;
}) => (
  <Modal trigger={label ?? t.finance.recordPayment} title={t.finance.recordPayment} variant={variant} menu={menu}>
    {(close) => <PaymentForm preset={preset} events={events} onDone={close} />}
  </Modal>
);

function RefundForm({ paymentId, remaining, onDone }: { paymentId: string; remaining: string; onDone: () => void }) {
  const [state, action] = useActionState(recordRefund.bind(null, paymentId), null as ActionState | null);
  const sticky = useStickyForm();
  useEffect(() => { if (state?.ok) onDone(); }, [state, onDone]);
  return (
    <form {...sticky} action={action} className="space-y-4">
      <Field label={t.finance.amount} error={state?.fieldErrors?.amount}><Input name="amount" inputMode="decimal" defaultValue={remaining} autoFocus required /></Field>
      <Field label={t.finance.notes}><Textarea name="notes" /></Field>
      {state?.error && <p role="alert" className="text-sm text-brand">{state.error}</p>}
      <div className="flex justify-end"><SubmitButton>{t.finance.refund}</SubmitButton></div>
    </form>
  );
}

export const RefundButton = ({ paymentId, remaining }: { paymentId: string; remaining: string }) => (
  <Modal trigger="Storna" title="Rimborsa o storna l'incasso" description="Per un rimborso al cliente o un incasso registrato per errore. Riduce l'incassato e resta nello storico." variant="secondary" size="sm">
    {(close) => <RefundForm paymentId={paymentId} remaining={remaining} onDone={close} />}
  </Modal>
);

export interface PaymentDefaults { id: string; amountCents: number; vatRate: number; method: string; paidAt: string; reference: string | null; source: string }

function EditPaymentForm({ def, onDone }: { def: PaymentDefaults; onDone: () => void }) {
  const [state, action] = useActionState(updatePayment.bind(null, def.id), null as ActionState | null);
  const sticky = useStickyForm();
  useEffect(() => { if (state?.ok) onDone(); }, [state, onDone]);
  const e = state?.fieldErrors ?? {};
  const manual = def.source === "manual";
  const split = splitStored(def.amountCents, vatSplit(def.amountCents, def.vatRate).vat);
  return (
    <form {...sticky} action={action} className="space-y-4">
      {manual ? <MoneyVat name="amount" label={t.finance.amount.replace(" (€)", "")} rate={Math.round(def.vatRate)} net={split.net} vat={split.vat} error={e.amount} required />
        : <p className="rounded-control bg-subtle px-3 py-2 text-sm"><strong>{formatEuro(def.amountCents)}</strong> <span className="text-muted">· importo e metodo arrivano dal sistema di pagamento e non si modificano. Per correggerli usa lo storno in Soldi.</span></p>}
      <div className="grid gap-3 sm:grid-cols-2">
        {manual && <Field label={t.finance.method}><Select name="method" defaultValue={def.method}>{METHODS.map((m) => <option key={m} value={m}>{t.finance.methods[m]}</option>)}</Select></Field>}
        <Field label={t.finance.paidAt} error={e.paid_at}><DateTimeInput name="paid_at" defaultValue={toRomeLocalInput(new Date(def.paidAt))} required /></Field>
        <Field label="Nota (facoltativa)" className="sm:col-span-2"><Input name="reference" defaultValue={def.reference ?? ""} /></Field>
      </div>
      {state?.error && <p role="alert" className="text-sm text-brand">{state.error}</p>}
      <div className="flex justify-end"><SubmitButton>{t.common.save}</SubmitButton></div>
    </form>
  );
}

function DeletePaymentForm({ id, onDone }: { id: string; onDone: () => void }) {
  const [state, action] = useActionState(deletePayment.bind(null, id), null as ActionState | null);
  useEffect(() => { if (state?.ok) onDone(); }, [state, onDone]);
  return (
    <form action={action} className="space-y-3">
      {state?.error && <p role="alert" className="text-sm text-brand">{state.error}</p>}
      <div className="flex justify-end"><SubmitButton>{t.common.delete}</SubmitButton></div>
    </form>
  );
}

/** Matita e cestino di un pagamento. Il cestino c'è solo per quelli inseriti a mano. */
export const PaymentButtons = ({ def }: { def: PaymentDefaults }) => (
  <span className="inline-flex shrink-0 items-center">
  <Modal trigger={<><Pencil size={14} aria-hidden="true" /><span className="sr-only">Modifica pagamento</span></>} title="Modifica pagamento" variant="ghost" size="sm" triggerClassName="relative px-2">
    {(close) => <EditPaymentForm def={def} onDone={close} />}
  </Modal>
  {def.source === "manual" && (
    <Modal trigger={<><Trash2 size={14} aria-hidden="true" /><span className="sr-only">Elimina pagamento</span></>} title="Eliminare il pagamento?" variant="ghost" size="sm" triggerClassName="relative px-2"
      description={`${formatEuro(def.amountCents)} non risulterà più registrato, insieme ai suoi eventuali rimborsi. Da usare per un pagamento aggiunto per errore.`}>
      {(close) => <DeletePaymentForm id={def.id} onDone={close} />}
    </Modal>
  )}
  </span>
);

export interface ExpenseDefaults {
  id: string; spent_on: string; supplier: string | null; description: string | null; net_cents: number; vat_cents: number;
  payment_status: string; category_id: string | null; opportunity_id: string | null; document_url?: string | null;
}
type ExpenseProps = { categories: { id: string; name: string }[]; events?: EventOption[]; opportunityId?: string; def?: ExpenseDefaults };

function ExpenseForm({ categories, events = [], opportunityId, def, onDone }: ExpenseProps & { onDone: () => void }) {
  const [state, action] = useActionState(saveExpense.bind(null, def?.id ?? null), null as ActionState | null);
  const sticky = useStickyForm();
  const [today] = useState(() => toRomeLocalInput().slice(0, 10));
  useEffect(() => { if (state?.ok) onDone(); }, [state, onDone]);
  const e = state?.fieldErrors ?? {};
  const split = def ? splitStored(def.net_cents + def.vat_cents, def.vat_cents) : null;
  // L'evento attuale resta selezionabile anche se non è più in elenco.
  const options = def?.opportunity_id && !events.some((x) => x.id === def.opportunity_id) ? [{ id: def.opportunity_id, label: "Evento collegato" }, ...events] : events;
  return (
    <form {...sticky} action={action} className="space-y-4">
      {opportunityId && <input type="hidden" name="opportunity_id" value={opportunityId} />}
      <MoneyVat name="net" label={t.finance.expenseAmount} net={split?.net} vat={split?.vat} error={e.net ?? e.net_vat} required autoFocus />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t.finance.category}>
          <Select name="category_id" defaultValue={def?.category_id ?? ""}>
            <option value="">{t.finance.noCategory}</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
        <Field label={t.finance.date} error={e.spent_on}><DateInput name="spent_on" defaultValue={def?.spent_on ?? today} /></Field>
        <Field label={t.finance.supplier}><Input name="supplier" defaultValue={def?.supplier ?? ""} /></Field>
        <Field label={t.finance.status}>
          <Select name="payment_status" defaultValue={def?.payment_status ?? "paid"}><option value="paid">{t.finance.paid}</option><option value="unpaid">{t.finance.unpaid}</option></Select>
        </Field>
        {!opportunityId && (
          <Field label={t.finance.event} className="sm:col-span-2">
            <Select name="opportunity_id" defaultValue={def?.opportunity_id ?? ""}><option value="">{t.finance.generalExpense}</option>{options.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</Select>
          </Field>
        )}
        <Field label={t.finance.description} className="sm:col-span-2"><Input name="description" defaultValue={def?.description ?? ""} /></Field>
        <Field label="Link fattura / ricevuta" error={e.document_url} className="sm:col-span-2"><Input name="document_url" placeholder="https://" defaultValue={def?.document_url ?? ""} /></Field>
      </div>
      {state?.error && <p role="alert" className="text-sm text-brand">{state.error}</p>}
      <div className="flex justify-end"><SubmitButton>{t.common.save}</SubmitButton></div>
    </form>
  );
}

export const NewExpenseButton = ({ variant = "primary", menu, ...p }: ExpenseProps & { variant?: "primary" | "secondary"; menu?: boolean }) => (
  <Modal trigger={t.finance.newExpense} title={t.finance.newExpense} variant={variant} menu={menu}>{(close) => <ExpenseForm {...p} onDone={close} />}</Modal>
);
export const EditExpenseButton = (p: ExpenseProps) => (
  <Modal trigger={t.common.edit} title="Modifica spesa" variant="secondary" menu>{(close) => <ExpenseForm {...p} onDone={close} />}</Modal>
);

function MetaSpendForm({ onDone }: { onDone: () => void }) {
  const [state, action] = useActionState(addMetaSpend, null as ActionState | null);
  const sticky = useStickyForm();
  const [months] = useState(() => lastMonths(toRomeLocalInput().slice(0, 10), 24).reverse());
  useEffect(() => { if (state?.ok) onDone(); }, [state, onDone]);
  return (
    <form {...sticky} action={action} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Mese" error={state?.fieldErrors?.month}><Select name="month" defaultValue={months[0]} className="capitalize">{months.map((k) => <option key={k} value={k}>{monthName(k)}</option>)}</Select></Field>
        <Field label="Spesa (€)" error={state?.fieldErrors?.amount}><Input name="amount" inputMode="decimal" placeholder="0,00" autoFocus required /></Field>
      </div>
      {state?.error && <p role="alert" className="text-sm text-brand">{state.error}</p>}
      <div className="flex justify-end"><SubmitButton>{t.common.save}</SubmitButton></div>
    </form>
  );
}

export const MetaSpendButton = () => (
  <Modal trigger="Aggiungi spesa Meta" title="Spesa Meta del mese" description="L'importo si somma a quelli già inseriti per il mese. Per correggerlo usa la scheda Spese.">
    {(close) => <MetaSpendForm onDone={close} />}
  </Modal>
);
