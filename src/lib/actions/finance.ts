"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getProfile } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { romeDayKey, romeLocalToUtc } from "@/lib/format";
import { t } from "@/lib/i18n/it";
import { DEFAULT_VAT_RATE } from "@/lib/money";
import { leadDueCents } from "@/lib/finance";
import { dealTotal } from "@/lib/marketing-fee";
import { dateField, euroField, grossCents, positiveEuro, uuid, vatRateOf } from "./fields";
import { errorState, logActivity, parseForm, type ActionState } from "./shared";
import { syncManualBookingPayment } from "./bookings";

const METHODS = ["cash", "card_pos", "bank_transfer", "gift_card", "other"] as const; // "stripe" solo dall'integrazione

const paymentSchema = z.object({
  amount: positiveEuro.refine((v) => v !== undefined, { message: t.validation.required }),
  method: z.enum(METHODS),
  paid_at: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, t.validation.date).optional(),
  amount_vat: euroField,
  reference: z.string().max(200).optional(),
  notes: z.string().max(1000).optional(),
  contact_id: uuid, opportunity_id: uuid, booking_id: uuid,
});

function refresh(contactId?: string, opportunityId?: string) {
  revalidatePath("/finance"); revalidatePath("/dashboard"); revalidatePath("/sales");
  if (contactId) revalidatePath(`/contacts/${contactId}`);
  if (opportunityId) revalidatePath(`/sales/${opportunityId}`);
}

export async function recordPayment(_: ActionState | null, fd: FormData): Promise<ActionState> {
  const me = await getProfile();
  if (!can(me.role, "payments.record")) return errorState(t.common.notAllowed);
  const parsed = parseForm(paymentSchema, fd);
  if (parsed.fieldErrors) return { fieldErrors: parsed.fieldErrors };
  const d = parsed.data;
  const gross = grossCents(d.amount, d.amount_vat)!;
  const paidAt = d.paid_at ? romeLocalToUtc(d.paid_at) : new Date();
  if (!paidAt) return { fieldErrors: { paid_at: t.validation.date } };
  const supabase = await createClient();

  // L'incasso di un evento è anche del suo referente.
  if (d.opportunity_id && !d.contact_id) {
    const { data } = await supabase.from("opportunities").select("contact_id").eq("id", d.opportunity_id).maybeSingle();
    d.contact_id = data?.contact_id ?? undefined;
  }

  // Avviso duplicati: stesso importo, stesso cliente o prenotazione, entro 24 ore. Il Stripe/POS potrebbe averlo già registrato.
  if (fd.get("confirm") !== "1" && (d.contact_id || d.booking_id)) {
    const from = new Date(paidAt.getTime() - 24 * 3600_000).toISOString();
    const to = new Date(paidAt.getTime() + 24 * 3600_000).toISOString();
    let q = supabase.from("payments").select("id", { head: true, count: "exact" }).eq("kind", "payment").eq("amount_cents", gross).gte("paid_at", from).lte("paid_at", to);
    q = d.booking_id ? q.eq("booking_id", d.booking_id) : q.eq("contact_id", d.contact_id!);
    const { count } = await q;
    if (count) return { warning: t.finance.duplicateBody };
  }
  const { error } = await supabase.from("payments").insert({
    kind: "payment", amount_cents: gross, method: d.method, paid_at: paidAt.toISOString(), vat_rate: vatRateOf(d.amount!, d.amount_vat),
    reference: d.reference ?? null, notes: d.notes ?? null, contact_id: d.contact_id ?? null, opportunity_id: d.opportunity_id ?? null,
    booking_id: d.booking_id ?? null, recorded_by: me.id,
  });
  if (error) return errorState();
  if (d.contact_id) await logActivity(supabase, { contact_id: d.contact_id, type: "payment", summary: "Pagamento registrato" });
  if (d.opportunity_id) await logActivity(supabase, { opportunity_id: d.opportunity_id, type: "payment", summary: "Pagamento registrato" });
  if (d.booking_id) { await syncManualBookingPayment(d.booking_id); revalidatePath(`/bookings/${d.booking_id}`); revalidatePath("/bookings"); }
  refresh(d.contact_id, d.opportunity_id);
  return { ok: true };
}

export async function recordRefund(paymentId: string, _: ActionState | null, fd: FormData): Promise<ActionState> {
  const me = await getProfile();
  if (!can(me.role, "payments.record")) return errorState(t.common.notAllowed);
  const parsed = parseForm(z.object({ amount: positiveEuro.refine((v) => v !== undefined, { message: t.validation.required }), notes: z.string().max(1000).optional() }), fd);
  if (parsed.fieldErrors) return { fieldErrors: parsed.fieldErrors };
  const supabase = await createClient();
  const { data: p } = await supabase.from("payments").select("*").eq("id", paymentId).single();
  if (!p || p.kind !== "payment") return errorState();
  const { data: refunds } = await supabase.from("payments").select("amount_cents").eq("refund_of", paymentId).eq("kind", "refund");
  const remaining = p.amount_cents - (refunds ?? []).reduce((a, r) => a + r.amount_cents, 0);
  if (parsed.data.amount! > remaining) return { fieldErrors: { amount: t.finance.refundTooHigh } };
  const { error } = await supabase.from("payments").insert({
    kind: "refund", refund_of: paymentId, amount_cents: parsed.data.amount, vat_rate: p.vat_rate, method: p.method,
    contact_id: p.contact_id, company_id: p.company_id, opportunity_id: p.opportunity_id, booking_id: p.booking_id, service_id: p.service_id,
    notes: parsed.data.notes ?? null, recorded_by: me.id,
  });
  if (error) return errorState();
  if (p.booking_id) { await syncManualBookingPayment(p.booking_id); revalidatePath(`/bookings/${p.booking_id}`); revalidatePath("/bookings"); }
  refresh(p.contact_id ?? undefined, p.opportunity_id ?? undefined);
  return { ok: true };
}

const editSchema = z.object({
  amount: positiveEuro, amount_vat: euroField, method: z.enum(METHODS).optional(),
  paid_at: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, t.validation.date),
  reference: z.string().max(200).optional(),
});

/**
 * Corregge un incasso o un rimborso (la modifica resta nel registro di controllo).
 * Quelli arrivati dalla piattaforma o da Stripe tengono importo e metodo: li governa il sistema di origine.
 */
export async function updatePayment(id: string, _: ActionState | null, fd: FormData): Promise<ActionState> {
  const me = await getProfile();
  if (!can(me.role, "payments.record")) return errorState(t.common.notAllowed);
  const parsed = parseForm(editSchema, fd);
  if (parsed.fieldErrors) return { fieldErrors: parsed.fieldErrors };
  const d = parsed.data;
  const paidAt = romeLocalToUtc(d.paid_at);
  if (!paidAt) return { fieldErrors: { paid_at: t.validation.date } };
  const supabase = await createClient();
  const { data: p } = await supabase.from("payments").select("id,kind,refund_of,source,contact_id,opportunity_id,booking_id").eq("id", id).single();
  if (!p) return errorState();
  const row: Record<string, unknown> = { paid_at: paidAt.toISOString(), reference: d.reference ?? null };
  if (p.source === "manual") {
    if (d.amount === undefined) return { fieldErrors: { amount: t.validation.required } };
    const gross = grossCents(d.amount, d.amount_vat)!;
    // I rimborsi non possono superare l'incasso a cui si riferiscono.
    const original = p.kind === "refund" ? p.refund_of : p.id;
    if (original) {
      const [{ data: base }, { data: refunds }] = await Promise.all([
        supabase.from("payments").select("amount_cents").eq("id", original).single(),
        supabase.from("payments").select("id,amount_cents").eq("refund_of", original).eq("kind", "refund"),
      ]);
      const others = (refunds ?? []).filter((r) => r.id !== id).reduce((a, r) => a + r.amount_cents, 0);
      if (p.kind === "refund" ? gross + others > (base?.amount_cents ?? 0) : gross < others) return { fieldErrors: { amount: t.finance.refundTooHigh } };
    }
    Object.assign(row, { amount_cents: gross, vat_rate: vatRateOf(d.amount, d.amount_vat), ...(d.method ? { method: d.method } : {}) });
  }
  const { error } = await supabase.from("payments").update(row).eq("id", id);
  if (error) return errorState();
  if (p.booking_id) { await syncManualBookingPayment(p.booking_id); revalidatePath(`/bookings/${p.booking_id}`); revalidatePath("/bookings"); }
  refresh(p.contact_id ?? undefined, p.opportunity_id ?? undefined);
  return { ok: true };
}

/**
 * "Incassato" dal menu di un lead: registra come incassato il residuo.
 * `expected` è l'importo mostrato nella conferma: se nel frattempo è cambiato non si registra nulla.
 */
export async function collectLeadDue(opportunityId: string, expected: number) {
  const me = await getProfile();
  if (!can(me.role, "payments.record") || !uuid.safeParse(opportunityId).success) return;
  const supabase = await createClient();
  const { data: o } = await supabase.from("opportunities")
    .select("contact_id,company_id,booking_id,agreed_value_cents,expected_value_cents,catering_mode,catering_cents,pipeline_stages(kind),bookings(source,status,total_cents,paid_cents)")
    .eq("id", opportunityId).single();
  if (!o) return;
  const linked = supabase.from("payments").select("kind,amount_cents,source");
  const { data: pays } = await (o.booking_id ? linked.or(`opportunity_id.eq.${opportunityId},booking_id.eq.${o.booking_id}`) : linked.eq("opportunity_id", opportunityId));
  const due = leadDueCents({
    won: (o.pipeline_stages as unknown as { kind: string } | null)?.kind === "won",
    totalCents: dealTotal({ value_cents: o.agreed_value_cents ?? o.expected_value_cents, catering_mode: o.catering_mode, catering_cents: o.catering_cents }),
    booking: o.bookings as unknown as { source: string; status: string; total_cents: number | null; paid_cents: number } | null,
  }, pays ?? []);
  if (due > 0 && due === expected) {
    const { error } = await supabase.from("payments").insert({
      kind: "payment", amount_cents: due, vat_rate: DEFAULT_VAT_RATE, method: "other", paid_at: new Date().toISOString(), reference: "Segnato come incassato",
      contact_id: o.contact_id, company_id: o.company_id, booking_id: o.booking_id, opportunity_id: opportunityId, recorded_by: me.id,
    });
    if (error) throw new Error("Incasso non registrato");
    if (o.booking_id) { await syncManualBookingPayment(o.booking_id); revalidatePath(`/bookings/${o.booking_id}`); revalidatePath("/bookings"); }
  }
  refresh(o.contact_id ?? undefined, opportunityId);
}

/** Elimina un incasso o rimborso inserito a mano per errore, insieme ai suoi eventuali rimborsi. */
export async function deletePayment(id: string): Promise<ActionState> {
  const me = await getProfile();
  if (!can(me.role, "payments.record") || !uuid.safeParse(id).success) return errorState(t.common.notAllowed);
  const supabase = await createClient();
  // Un'unica istruzione: il pagamento e i rimborsi collegati spariscono insieme.
  const { data, error } = await supabase.from("payments").delete().or(`id.eq.${id},refund_of.eq.${id}`).select("id,contact_id,opportunity_id,booking_id");
  if (error || !data?.length) return errorState("Pagamento non eliminato. Controlla che l'ultimo aggiornamento del database sia stato eseguito.");
  const { contact_id, opportunity_id, booking_id } = data[0];
  if (booking_id) { await syncManualBookingPayment(booking_id); revalidatePath(`/bookings/${booking_id}`); revalidatePath("/bookings"); }
  refresh(contact_id ?? undefined, opportunity_id ?? undefined);
  return { ok: true };
}

// ---------------------------------------------------------------- spese
const expenseSchema = z.object({
  spent_on: dateField,
  supplier: z.string().max(200).optional(),
  category_id: uuid,
  description: z.string().max(500).optional(),
  net: euroField.refine((v) => v !== undefined, { message: t.validation.required }),
  net_vat: euroField,
  opportunity_id: uuid,
  payment_status: z.enum(["paid", "unpaid"]).default("paid"),
  document_url: z.url({ protocol: /^https?$/, message: t.validation.url }).max(1000).optional(),
});

function expenseRow(d: z.output<typeof expenseSchema>) {
  return {
    ...(d.spent_on ? { spent_on: d.spent_on } : {}), supplier: d.supplier ?? null, category_id: d.category_id ?? null, description: d.description ?? null,
    net_cents: d.net!, vat_cents: d.net_vat ?? 0, payment_status: d.payment_status, opportunity_id: d.opportunity_id ?? null,
    document_url: d.document_url ?? null,
  };
}

function refreshExpenses(opportunityId?: string) {
  revalidatePath("/finance"); revalidatePath("/dashboard");
  if (opportunityId) revalidatePath(`/sales/${opportunityId}`);
}

/** Crea (id assente) o modifica una spesa. */
export async function saveExpense(id: string | null, _: ActionState | null, fd: FormData): Promise<ActionState> {
  const me = await getProfile();
  if (!can(me.role, "payments.record")) return errorState(t.common.notAllowed);
  const parsed = parseForm(expenseSchema, fd);
  if (parsed.fieldErrors) return { fieldErrors: parsed.fieldErrors };
  const supabase = await createClient();
  const row = expenseRow(parsed.data);
  const { error } = id ? await supabase.from("expenses").update(row).eq("id", id) : await supabase.from("expenses").insert(row);
  if (error) return errorState();
  refreshExpenses(parsed.data.opportunity_id);
  return { ok: true };
}

const metaSpendSchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, t.validation.date),
  amount: positiveEuro.refine((v) => v !== undefined, { message: t.validation.required }),
});

/** Spesa pubblicitaria Meta di un mese: una spesa "Pubblicità" con fornitore Meta (datata fine mese, o oggi se è il mese in corso). */
export async function addMetaSpend(_: ActionState | null, fd: FormData): Promise<ActionState> {
  const me = await getProfile();
  if (!can(me.role, "payments.record")) return errorState(t.common.notAllowed);
  const parsed = parseForm(metaSpendSchema, fd);
  if (parsed.fieldErrors) return { fieldErrors: parsed.fieldErrors };
  const { month, amount } = parsed.data;
  const today = romeDayKey(new Date());
  if (month > today.slice(0, 7)) return { fieldErrors: { month: t.validation.date } };
  const [y, m] = month.split("-").map(Number);
  const supabase = await createClient();
  const { data: category } = await supabase.from("expense_categories").select("id").ilike("name", "pubblicità").limit(1).maybeSingle();
  if (!category) return errorState("Manca la categoria di spesa «Pubblicità».");
  const { error } = await supabase.from("expenses").insert({
    spent_on: month === today.slice(0, 7) ? today : new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10),
    supplier: "Meta", category_id: category.id, description: "Meta Ads", net_cents: amount, vat_cents: 0, payment_status: "paid",
  });
  if (error) return errorState();
  refreshExpenses();
  return { ok: true };
}

export async function setExpensePaid(id: string) {
  const me = await getProfile();
  if (!can(me.role, "payments.record")) return;
  const supabase = await createClient();
  await supabase.from("expenses").update({ payment_status: "paid" }).eq("id", id);
  refreshExpenses();
}

export async function deleteExpense(id: string) {
  const me = await getProfile();
  if (!can(me.role, "payments.record")) return;
  const supabase = await createClient();
  await supabase.from("expenses").delete().eq("id", id);
  refreshExpenses();
}
