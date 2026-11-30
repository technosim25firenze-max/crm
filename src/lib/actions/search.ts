"use server";
import { createClient } from "@/lib/supabase/server";
import { foldText } from "@/lib/search";
import { findBookings, findCompanies, findContacts, findDeals } from "@/lib/search-data";
import { formatDateTime } from "@/lib/format";
import { t } from "@/lib/i18n/it";

export type SearchScope = "contacts" | "companies" | "sales" | "bookings";
export interface SearchHit { id: string; name: string; sub: string; href: string }

const KIND: Record<SearchScope, string> = { contacts: "Contatto", companies: "Azienda", sales: "Lead", bookings: "Prenotazione" };
const join = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(" · ");

async function hitsFor(db: Awaited<ReturnType<typeof createClient>>, scope: SearchScope, q: string, limit: number): Promise<SearchHit[]> {
  if (scope === "companies")
    return (await findCompanies(db, q)).slice(0, limit).map((c) => ({ id: c.id, name: c.name, sub: join(c.industry, c.city), href: `/companies/${c.id}` }));
  if (scope === "sales")
    return (await findDeals(db, q)).slice(0, limit).map((d) => ({ id: d.id, name: d.title, sub: join(d.stage, d.eventType), href: `/sales/${d.id}` }));
  if (scope === "bookings")
    return (await findBookings(db, q)).slice(0, limit).map((b) => ({ id: b.id, name: b.customer_name ?? t.bookingsPage.title, sub: join(b.service_name, formatDateTime(b.starts_at)), href: `/bookings/${b.id}` }));
  return (await findContacts(db, q)).slice(0, limit).map((c) => ({ id: c.id, name: c.display_name ?? t.contacts.noName, sub: join(c.email, c.phone), href: `/contacts/${c.id}` }));
}

/**
 * Senza testo: l'elenco iniziale di `scope`. Con testo: i risultati di `scope`; con `everywhere` anche quelli
 * di tutte le altre sezioni (prima `scope`), ciascuno con l'indicazione del tipo.
 */
export async function searchEntities(scope: SearchScope, q: string, everywhere = false): Promise<SearchHit[]> {
  const has = foldText(q).length > 0;
  const db = await createClient();
  if (!has || !everywhere) return hitsFor(db, scope, q, has ? 20 : 50);
  const scopes = [scope, ...(["sales", "contacts", "companies", "bookings"] as const).filter((s) => s !== scope)];
  const groups = await Promise.all(scopes.map(async (s) =>
    (await hitsFor(db, s, q, s === scope ? 20 : 6)).map((h) => ({ ...h, sub: join(KIND[s], h.sub) }))));
  return groups.flat();
}
