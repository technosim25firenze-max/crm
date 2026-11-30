/** Compenso marketing: quota (di norma il 20%) di quanto incassato dai clienti arrivati da Meta/social, o segnati a mano. */
export const SOCIAL_SOURCES = ["meta_ads", "meta_lead_ads", "instagram_organic", "facebook_organic", "referral_meta"];

export interface FeeSettings { percent: number; on: "gross" | "net"; catering: boolean }
export const DEFAULT_FEE: FeeSettings = { percent: 20, on: "gross", catering: true };

export interface FeeDeal {
  marketing_fee?: boolean | null; source?: string | null; channel?: string | null;
  value_cents?: number | null; catering_mode?: string | null; catering_cents?: number | null;
}
export interface FeeContact { marketing_fee?: boolean | null; source?: string | null }

/** Scelta sul lead, altrimenti scelta sul cliente, altrimenti automatico: origine social o contatto via Instagram/modulo Meta. */
export function feeApplies(deal: FeeDeal | null | undefined, contact: FeeContact | null | undefined): boolean {
  if (deal?.marketing_fee != null) return deal.marketing_fee;
  if (contact?.marketing_fee != null) return contact.marketing_fee;
  return [deal?.source, contact?.source].some((s) => !!s && SOCIAL_SOURCES.includes(s)) || deal?.channel === "meta_form" || deal?.channel === "instagram_dm";
}

/** Totale dell'evento IVA inclusa: il valore più il catering quando è preventivato a parte. null se non c'è nulla. */
export function dealTotal(d: FeeDeal): number | null {
  const extra = d.catering_mode === "separate" ? d.catering_cents ?? 0 : 0;
  return d.value_cents == null && !extra ? null : (d.value_cents ?? 0) + extra;
}

/** Compenso maturato su un movimento (i rimborsi lo riducono). */
export function feeCents(
  payment: { kind: string; amount_cents: number; vat_rate: number }, deal: FeeDeal | null | undefined, contact: FeeContact | null | undefined, s: FeeSettings,
): number {
  if (!feeApplies(deal, contact)) return 0;
  let base = s.on === "net" ? payment.amount_cents / (1 + Number(payment.vat_rate) / 100) : payment.amount_cents;
  if (!s.catering && deal) {
    const total = dealTotal(deal) ?? 0;
    if (total > 0 && deal.catering_mode !== "none") base *= Math.max(0, 1 - (deal.catering_cents ?? 0) / total);
  }
  return (payment.kind === "refund" ? -1 : 1) * Math.round((base * s.percent) / 100);
}
