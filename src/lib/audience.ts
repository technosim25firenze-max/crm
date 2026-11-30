/** Pubblici per le email di marketing: chi sono, chi si può contattare, auguri. */
import { searchRows } from "@/lib/search";

export const AUDIENCES = {
  all: "Tutti i clienti", birthdays: "Compleanni del mese", sessions: "Venuti a guidare", events: "Contattati per eventi", inactive: "Non vengono da 60 giorni",
} as const;
export type AudienceKey = keyof typeof AUDIENCES;

export interface Person {
  id: string; name: string; first_name: string | null; email: string | null; phone: string | null; birthday: string | null; tags: string[];
  preferences: string | null; consent: boolean; sessions: number; last_visit: string | null; event_lead: boolean;
}

export function selectAudience(people: Person[], opts: { audience: AudienceKey; tag?: string; q?: string }, today: string): Person[] {
  const cutoff = new Date(Date.parse(`${today}T00:00:00Z`) - 60 * 86400000).toISOString().slice(0, 10);
  const list = people.filter((p) => {
    if (opts.tag && !p.tags.includes(opts.tag)) return false;
    if (opts.audience === "birthdays") return p.birthday?.slice(5, 7) === today.slice(5, 7);
    if (opts.audience === "sessions") return p.sessions > 0;
    if (opts.audience === "events") return p.event_lead;
    if (opts.audience === "inactive") return p.last_visit !== null && p.last_visit < cutoff;
    return true;
  });
  return searchRows(list, opts.q, (p) => ({ names: [p.name], other: [p.email, p.preferences, ...p.tags], phones: [p.phone] }));
}

/** Prossimi compleanni entro `days` giorni (oggi compreso), dal più vicino. Il 29 febbraio si festeggia il 28 negli anni non bisestili. */
export function upcomingBirthdays<T extends { birthday: string | null }>(people: T[], today: string, days = 14): (T & { in_days: number })[] {
  const start = Date.parse(`${today}T00:00:00Z`), year = Number(today.slice(0, 4));
  return people.flatMap((p) => {
    if (!p.birthday) return [];
    const [, m, d] = p.birthday.split("-").map(Number);
    const on = (y: number) => Date.UTC(y, m - 1, Math.min(d, new Date(Date.UTC(y, m, 0)).getUTCDate()));
    const next = on(year) >= start ? on(year) : on(year + 1);
    const in_days = Math.round((next - start) / 86400000);
    return in_days <= days ? [{ ...p, in_days }] : [];
  }).sort((a, b) => a.in_days - b.in_days);
}

/** Sostituisce {nome} con il nome del destinatario. */
export const personalize = (text: string, firstName: string | null | undefined) => text.replace(/\{nome\}/gi, firstName?.trim() || "").replace(/ +([,!.?])/g, "$1");
