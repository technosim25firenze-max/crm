import { romeDayKey, romeMonthKey } from "./format";

export interface PaymentRow {
  kind: "payment" | "refund"; amount_cents: number; vat_rate: number; method: string; paid_at: string;
  contact_id?: string | null; service_id?: string | null;
}

const sign = (p: PaymentRow) => (p.kind === "refund" ? -1 : 1);
const netOf = (p: PaymentRow) => Math.round(p.amount_cents / (1 + p.vat_rate / 100));

export interface PaymentSummary {
  grossCents: number;      // incassato lordo al netto dei rimborsi
  netCents: number;        // incassato IVA esclusa, al netto dei rimborsi
  vatCents: number;
  refundsGrossCents: number;
  count: number;           // numero di incassi (non rimborsi)
  averageGrossCents: number;
  byMethod: Record<string, number>;   // lordo netto rimborsi
  byMonth: Record<string, number>;    // netto IVA, chiave YYYY-MM (Roma)
  byDay: Record<string, number>;      // netto IVA, chiave YYYY-MM-DD (Roma)
}

/** Riepilogo incassi. I rimborsi riducono l'incassato; l'IVA è scorporata per movimento con l'aliquota registrata. */
export function summarizePayments(rows: PaymentRow[]): PaymentSummary {
  const s: PaymentSummary = { grossCents: 0, netCents: 0, vatCents: 0, refundsGrossCents: 0, count: 0, averageGrossCents: 0, byMethod: {}, byMonth: {}, byDay: {} };
  let paymentsGross = 0;
  for (const p of rows) {
    const k = sign(p), net = netOf(p);
    s.grossCents += k * p.amount_cents;
    s.netCents += k * net;
    s.vatCents += k * (p.amount_cents - net);
    s.byMethod[p.method] = (s.byMethod[p.method] ?? 0) + k * p.amount_cents;
    const mk = romeMonthKey(p.paid_at);
    s.byMonth[mk] = (s.byMonth[mk] ?? 0) + k * net;
    const dk = romeDayKey(p.paid_at);
    s.byDay[dk] = (s.byDay[dk] ?? 0) + k * net;
    if (p.kind === "refund") s.refundsGrossCents += p.amount_cents;
    else { s.count++; paymentsGross += p.amount_cents; }
  }
  s.averageGrossCents = s.count ? Math.round(paymentsGross / s.count) : 0;
  return s;
}

export interface StripeSummary {
  collectedCents: number;  // totale incassato (lordo IVA), al netto dei rimborsi
  feeCents: number;        // commissioni Stripe sugli incassi
  vatCents: number;        // IVA scorporata dall'incassato
  totalCents: number;      // quanto resta: incassato − commissioni − IVA
  missingFee: number;      // incassi senza commissione nota
}

/** Riepilogo dei soli incassi Stripe, con le quattro voci separate. Le commissioni non vengono restituite sui rimborsi. */
export function summarizeStripe(rows: (PaymentRow & { stripe_fee_cents?: number | null })[]): StripeSummary {
  const stripe = rows.filter((p) => p.method === "stripe");
  const base = summarizePayments(stripe);
  const payments = stripe.filter((p) => p.kind === "payment");
  const feeCents = payments.reduce((a, p) => a + (p.stripe_fee_cents ?? 0), 0);
  return {
    collectedCents: base.grossCents, feeCents, vatCents: base.vatCents,
    totalCents: base.grossCents - feeCents - base.vatCents,
    missingFee: payments.filter((p) => p.stripe_fee_cents == null).length,
  };
}

/** Residuo da incassare: valore concordato meno incassato (netto rimborsi), mai negativo. */
export function outstandingCents(agreedCents: number | null | undefined, collectedCents: number): number {
  return Math.max(0, (agreedCents ?? 0) - collectedCents);
}

/**
 * Residuo di una prenotazione = totale − incassato dichiarato dalla piattaforma (già replicato come pagamento "booking_platform")
 * − pagamenti registrati a mano. I pagamenti della piattaforma non si sommano di nuovo: sono lo stesso denaro.
 */
export function bookingOutstandingCents(totalCents: number | null, declaredPaidCents: number, manualCollectedCents: number): number {
  return outstandingCents(totalCents, declaredPaidCents + manualCollectedCents);
}

export interface ExpenseRow { net_cents: number; vat_cents: number; category_kind?: "fixed" | "variable" | null }

export function summarizeExpenses(rows: ExpenseRow[]) {
  let net = 0, total = 0, fixed = 0, variable = 0;
  for (const e of rows) {
    net += e.net_cents; total += e.net_cents + e.vat_cents;
    if (e.category_kind === "variable") variable += e.net_cents; else fixed += e.net_cents;
  }
  return { netCents: net, totalCents: total, fixedNetCents: fixed, variableNetCents: variable };
}

/** Margine di contribuzione stimato = incassato netto IVA − spese nette. NON è utile contabile. */
export const contributionMarginCents = (collectedNet: number, expensesNet: number) => collectedNet - expensesNet;

export function growthPercent(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

/** Stato pagamento di una prenotazione manuale, calcolato dai pagamenti registrati (lordi) e dai rimborsi. */
export function manualPaymentStatus(totalCents: number | null, paymentsGross: number, refundsGross: number): "unpaid" | "partially_paid" | "paid" | "partially_refunded" | "refunded" {
  const collected = paymentsGross - refundsGross;
  if (paymentsGross > 0 && refundsGross > 0) return collected <= 0 ? "refunded" : "partially_refunded";
  if (collected <= 0) return "unpaid";
  return totalCents != null && totalCents > 0 && collected >= totalCents ? "paid" : "partially_paid";
}

/**
 * Quanto manca da incassare su una scheda: per una prenotazione vale il suo residuo (se non è annullata),
 * altrimenti il residuo dell'evento una volta in fase "vinta".
 */
export function leadDueCents(
  lead: { won: boolean; totalCents: number | null; booking?: { source: string; status: string; total_cents: number | null; paid_cents: number } | null },
  payments: { kind: string; amount_cents: number; source?: string | null }[],
): number {
  const { booking } = lead;
  if (booking) {
    if (!["pending", "confirmed", "completed"].includes(booking.status)) return 0;
    return bookingOutstandingCents(booking.total_cents, booking.source === "manual" ? 0 : booking.paid_cents, opportunityCollectedCents(payments.filter((p) => p.source === "manual")));
  }
  return lead.won ? outstandingCents(lead.totalCents, opportunityCollectedCents(payments)) : 0;
}

/**
 * Incassato di una scheda di vendita. Per una scheda nata da una prenotazione si segue la stessa regola del residuo:
 * incassato dichiarato dalla piattaforma + pagamenti registrati a mano (quelli della piattaforma sono lo stesso denaro).
 */
export function opportunityCollectedCents(
  payments: { kind: string; amount_cents: number; source?: string | null }[],
  booking?: { source: string; paid_cents: number } | null,
): number {
  const net = (rows: typeof payments) => rows.reduce((a, r) => a + (r.kind === "refund" ? -1 : 1) * r.amount_cents, 0);
  if (!booking) return net(payments);
  return (booking.source === "manual" ? 0 : booking.paid_cents) + net(payments.filter((p) => p.source === "manual"));
}

export interface PeriodResult { collected: number; vat: number; expenses: number; stripeFees: number; feeDue: number; feePaid: number; result: number }

/**
 * Conto di un periodo, importi IVA inclusa: risultato = incassato − spese (escluse quelle di compenso, comprese le
 * commissioni Stripe) − compenso maturato.
 * Il compenso pagato è mostrato a parte: è lo stesso denaro del maturato, non si sottrae due volte.
 */
export function periodResult(
  payments: { kind: string; amount_cents: number; vat_rate: number; fee_cents: number; stripe_fee_cents?: number | null }[], expenses: { total_cents: number; isFee: boolean }[],
): PeriodResult {
  const r = { collected: 0, vat: 0, expenses: 0, stripeFees: 0, feeDue: 0, feePaid: 0, result: 0 };
  for (const p of payments) {
    const k = p.kind === "refund" ? -1 : 1;
    r.collected += k * p.amount_cents;
    r.vat += k * (p.amount_cents - Math.round(p.amount_cents / (1 + p.vat_rate / 100)));
    r.feeDue += p.fee_cents;
    if (p.kind === "payment") r.stripeFees += p.stripe_fee_cents ?? 0;
  }
  for (const e of expenses) if (e.isFee) r.feePaid += e.total_cents; else r.expenses += e.total_cents;
  r.expenses += r.stripeFees;
  r.result = r.collected - r.expenses - r.feeDue;
  return r;
}

/** Ultimi `count` mesi come "YYYY-MM", dal più vecchio, terminando nel mese di `today` (YYYY-MM-DD). */
export function lastMonths(today: string, count: number): string[] {
  const [y, m] = today.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => new Date(Date.UTC(y, m - count + i, 1)).toISOString().slice(0, 7));
}
