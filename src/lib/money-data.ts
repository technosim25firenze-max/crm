import "server-only";
import { fetchAll } from "@/lib/search";
import { dealTitle } from "@/lib/format";
import { dealTotal, feeCents, type FeeContact, type FeeDeal, type FeeSettings } from "@/lib/marketing-fee";
import { bookingOutstandingCents, outstandingCents, type PaymentRow } from "@/lib/finance";
import type { createClient } from "@/lib/supabase/server";

type Db = Awaited<ReturnType<typeof createClient>>;
type Named = { name: string } | null;

export interface Deal extends FeeDeal {
  id: string; title: string; contact_id: string | null; booking_id: string | null; stageKind: string; total: number | null; created_at: string; event_date: string | null;
}
export interface LedgerPayment extends PaymentRow {
  id: string; refund_of: string | null; reference: string | null; source: string; opportunity_id: string | null; booking_id: string | null; contact_id: string | null; fee_cents: number; stripe_fee_cents: number | null;
}
export interface LedgerExpense {
  id: string; spent_on: string; supplier: string | null; description: string | null; net_cents: number; vat_cents: number; total_cents: number;
  payment_status: string; opportunity_id: string | null; category_id: string | null; category: string; isFee: boolean;
}

/** Trattative con titolo, stato e totale (incluso il catering a parte). */
export async function loadDeals(db: Db): Promise<Deal[]> {
  const rows = await fetchAll((a, b) => db.from("opportunities")
    .select("id,name,contact_id,booking_id,source,channel,marketing_fee,agreed_value_cents,expected_value_cents,catering_mode,catering_cents,created_at,event_date,companies(name),contacts(display_name),pipeline_stages(kind)")
    .order("created_at", { ascending: false }).order("id").range(a, b));
  return rows.map((o) => {
    const d = {
      id: o.id, contact_id: o.contact_id, booking_id: o.booking_id, source: o.source, channel: o.channel, marketing_fee: o.marketing_fee,
      value_cents: o.agreed_value_cents ?? o.expected_value_cents, catering_mode: o.catering_mode, catering_cents: o.catering_cents,
      created_at: o.created_at, event_date: o.event_date,
      title: dealTitle((o.companies as unknown as Named)?.name, (o.contacts as unknown as { display_name: string } | null)?.display_name, o.name),
      stageKind: (o.pipeline_stages as unknown as { kind: string } | null)?.kind ?? "open",
    };
    return { ...d, total: dealTotal(d) };
  });
}

/** Registro completo di incassi (con il compenso marketing maturato su ciascuno) e spese. */
export async function loadLedger(db: Db, settings: FeeSettings) {
  const [deals, payRows, expRows, contactRows] = await Promise.all([
    loadDeals(db),
    fetchAll((a, b) => db.from("payments").select("id,kind,refund_of,amount_cents,vat_rate,method,paid_at,reference,source,opportunity_id,booking_id,contact_id,stripe_fee_cents")
      .order("paid_at", { ascending: false }).order("id").range(a, b)),
    fetchAll((a, b) => db.from("expenses").select("id,spent_on,supplier,description,net_cents,vat_cents,total_cents,payment_status,opportunity_id,category_id,expense_categories(name,role)")
      .order("spent_on", { ascending: false }).order("id").range(a, b)),
    fetchAll((a, b) => db.from("contacts").select("id,display_name,source,marketing_fee").order("id").range(a, b)),
  ]);
  const byDeal = new Map(deals.map((d) => [d.id, d]));
  const byBooking = new Map(deals.filter((d) => d.booking_id).map((d) => [d.booking_id!, d]));
  const contacts = new Map(contactRows.map((c) => [c.id as string, c as FeeContact & { id: string; display_name: string | null }]));
  const dealOf = (p: { opportunity_id: string | null; booking_id: string | null }) => byDeal.get(p.opportunity_id ?? "") ?? byBooking.get(p.booking_id ?? "");
  const payments: LedgerPayment[] = payRows.map((raw) => {
    const p = { ...raw, vat_rate: Number(raw.vat_rate) } as LedgerPayment;
    const deal = dealOf(p);
    return { ...p, opportunity_id: p.opportunity_id ?? deal?.id ?? null, fee_cents: feeCents(p, deal, contacts.get(p.contact_id ?? deal?.contact_id ?? ""), settings) };
  });
  const expenses: LedgerExpense[] = expRows.map((e) => {
    const cat = e.expense_categories as unknown as { name: string; role: string | null } | null;
    return { ...(e as unknown as LedgerExpense), category: cat?.name ?? "Senza categoria", isFee: cat?.role === "marketing_fee" };
  });
  return { deals, payments, expenses, contacts, byDeal };
}

/** Da incassare: eventi prenotati e sessioni non ancora saldati. */
export async function loadOutstanding(db: Db, deals: Deal[], payments: LedgerPayment[]) {
  const bookings = await fetchAll((a, b) => db.from("bookings").select("id,customer_name,starts_at,total_cents,paid_cents,source")
    .eq("is_test", false).in("status", ["pending", "confirmed", "completed"]).gt("total_cents", 0).order("starts_at").order("id").range(a, b));
  const net = (rows: LedgerPayment[]) => rows.reduce((a, r) => a + (r.kind === "refund" ? -1 : 1) * r.amount_cents, 0);
  const byDeal = Map.groupBy(payments.filter((p) => p.opportunity_id), (p) => p.opportunity_id!);
  const byBooking = Map.groupBy(payments.filter((p) => p.booking_id && p.source === "manual"), (p) => p.booking_id!);
  return [
    ...deals.filter((d) => d.stageKind === "won" && !d.booking_id && (d.total ?? 0) > 0)
      .map((d) => ({ key: `o${d.id}`, href: `/sales/${d.id}`, label: d.title, date: d.event_date, due: outstandingCents(d.total, net(byDeal.get(d.id) ?? [])) })),
    ...bookings.map((b) => ({ key: `b${b.id}`, href: `/bookings/${b.id}`, label: b.customer_name ?? "Prenotazione", date: b.starts_at as string,
      due: bookingOutstandingCents(b.total_cents, b.source === "manual" ? 0 : b.paid_cents, net(byBooking.get(b.id) ?? [])) })),
  ].filter((x) => x.due > 0).sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"));
}
