import { romeDayKey } from "./format";

export type Staleness = "warn" | "late" | null;

const dayNumber = (key: string) => { const [y, m, d] = key.split("-").map(Number); return Date.UTC(y, m - 1, d) / 86400000; };

/**
 * Quanto è ferma una scheda dall'ultimo contatto: "warn" (giallo) dopo 72 ore, "late" (rosso) dopo 7 giorni di calendario (Europe/Rome).
 */
export function staleness(lastContactAt: string | null | undefined, now: Date = new Date()): Staleness {
  if (!lastContactAt) return null;
  const last = new Date(lastContactAt);
  if (dayNumber(romeDayKey(now)) - dayNumber(romeDayKey(last)) >= 7) return "late";
  if (now.getTime() - last.getTime() >= 72 * 3600 * 1000) return "warn";
  return null;
}

/** Spostare una scheda in una di queste fasi vuol dire aver contattato il cliente: azzera l'attesa. */
export const CONTACT_STAGES = ["Chiamato", "Messaggio inviato"];

/** Fasi "in parcheggio": le schede qui non diventano mai gialle né rosse. */
export const NEVER_STALE_STAGES = ["Da riattivare"];

/** Urgenza di una scheda: solo nelle fasi aperte, escluse quelle in parcheggio. */
export const cardStaleness = (stage: { name: string; kind: string } | undefined, lastContactAt: string | null | undefined, now?: Date): Staleness =>
  stage?.kind === "open" && !NEVER_STALE_STAGES.includes(stage.name) ? staleness(lastContactAt, now) : null;

/** Classi della scheda per ogni livello. */
export const STALE_CARD: Record<NonNullable<Staleness>, string> = {
  warn: "border-warning/30 bg-warning-soft",
  late: "border-brand/35 bg-danger-soft",
};
