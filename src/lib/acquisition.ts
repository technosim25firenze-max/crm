/** Da dove arrivano i clienti e quanto rende la pubblicità Meta. Funzioni pure. */
import { normalizeSource, type Source } from "./sources";

type Origin = { source?: string | null; channel?: string | null } | null | undefined;

/**
 * Origine di un lead o di un incasso: quella scritta sulla scheda, anche se è "Sconosciuta" (è ciò che si vede aprendola).
 * Quella del contatto vale solo per gli incassi senza scheda.
 */
export function originOf(deal: Origin, contact?: Origin): Source {
  return normalizeSource(deal ? deal.source : contact?.source);
}

/** Viene dalla pubblicità Meta: annunci, referenze attribuite a Meta o modulo Meta. Il social organico non conta. */
export function fromMetaAds(deal: Origin, contact?: Origin): boolean {
  const s = originOf(deal, contact);
  return s === "meta_ads" || s === "referral_meta" || deal?.channel === "meta_form";
}

/** Spesa pubblicitaria Meta: categoria "Pubblicità" con Meta, Facebook o Instagram in fornitore o descrizione. */
export const isAdSpend = (e: { category: string }) => /pubblicit/i.test(e.category);
export const isMetaSpend = (e: { category: string; supplier: string | null; description: string | null }) =>
  isAdSpend(e) && /\b(meta|facebook|instagram|fb|ig)\b/i.test(`${e.supplier ?? ""} ${e.description ?? ""}`);

export const SLOTS = 5;

/** Le origini con un colore proprio: le più frequenti di sempre, così il colore non cambia cambiando periodo. */
export function topSources(all: Source[]): Source[] {
  const count = new Map<Source, number>();
  for (const s of all) count.set(s, (count.get(s) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, SLOTS).map(([s]) => s);
}

export interface Slice { label: string; value: number; color: string; href?: string }

/** Fette di una torta: un colore per ogni origine principale, il resto in "Altre origini". Valori ≤ 0 esclusi. */
export function slices(values: Map<Source, number>, top: Source[], label: (s: Source) => string, href: (s: Source) => string): Slice[] {
  const main = top.map((s, i) => ({ label: label(s), value: values.get(s) ?? 0, color: `var(--chart-${i + 1})`, href: href(s) }));
  const rest = [...values].filter(([s]) => !top.includes(s)).reduce((a, [, v]) => a + Math.max(0, v), 0);
  return [...main, { label: "Altre origini", value: rest, color: "var(--chart-other)" }].filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
}

export interface CohortDeal { id: string; contact_id: string | null; booking_id: string | null; created_at: string; stageKind: string; total: number | null; event_date?: string | null; source?: string | null; channel?: string | null }

/**
 * Prenotazioni portate dai lead Meta, ciascuna con il mese in cui il lead è arrivato (anche se la prenotazione è successiva).
 * Valgono la scheda del lead una volta "Prenotato" e le prenotazioni dal sito fatte dopo dallo stesso cliente.
 * Stesso cliente e stessa data evento sono la stessa prenotazione: conta una volta, quella del sito (ha i pagamenti veri).
 */
export function metaCohort<D extends CohortDeal>(deals: D[], isMeta: (d: D) => boolean, monthOf: (iso: string) => string) {
  const leads = deals.filter((d) => !d.booking_id && isMeta(d));
  const first = new Map<string, string>();
  for (const d of leads) if (d.contact_id && (!first.has(d.contact_id) || d.created_at < first.get(d.contact_id)!)) first.set(d.contact_id, d.created_at);
  const online = deals.filter((d) => d.booking_id && d.stageKind === "won" && d.contact_id && first.has(d.contact_id) && d.created_at >= first.get(d.contact_id)!);
  const sameEvent = (d: D) => d.contact_id != null && d.event_date != null && online.some((b) => b.contact_id === d.contact_id && b.event_date === d.event_date);
  const booked = [
    ...leads.filter((d) => d.stageKind === "won" && !sameEvent(d)).map((deal) => ({ deal, leadAt: deal.created_at })),
    ...online.map((deal) => ({ deal, leadAt: first.get(deal.contact_id!)! })),
  ].map((x) => ({ ...x, month: monthOf(x.leadAt) }));
  return { leads, booked };
}

/**
 * Resa dei lead di un periodo, qualunque sia la data di pagamento: quanto hanno già incassato
 * e quanto hanno prenotato ma non ancora pagato. `paid` = incasso netto per scheda, `due` = residuo di una prenotazione.
 */
export function cohortMoney<D extends CohortDeal>(leads: D[], booked: D[], paid: (d: D) => number, due: (d: D) => number) {
  const won = new Set(booked.map((d) => d.id));
  const open = booked.reduce((a, d) => a + due(d), 0);
  const collected = booked.reduce((a, d) => a + (d.total == null ? paid(d) : d.total - due(d)), 0)
    + leads.filter((d) => !won.has(d.id)).reduce((a, d) => a + paid(d), 0); // acconti di lead non ancora "Prenotati"
  return { collected, open, total: collected + open };
}
