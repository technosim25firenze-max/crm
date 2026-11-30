import "server-only";
import { fetchAll } from "@/lib/search";
import { romeDayKey } from "@/lib/format";
import type { Person } from "@/lib/audience";
import type { createClient } from "@/lib/supabase/server";

type Db = Awaited<ReturnType<typeof createClient>>;

/** Clienti attivi con consenso email, visite e interesse per eventi. Fornitori e "non contattare" restano fuori. */
export async function loadPeopleForMarketing(db: Db): Promise<Person[]> {
  const now = new Date().toISOString();
  const [contacts, consents, bookings, leads] = await Promise.all([
    fetchAll((a, b) => db.from("contacts").select("id,display_name,first_name,email,phone,birthday,sim_preferences,contact_tags(tags(name))")
      .is("archived_at", null).eq("do_not_contact", false).neq("kind", "supplier").order("display_name").order("id").range(a, b)),
    fetchAll((a, b) => db.from("marketing_consents").select("contact_id,status").eq("channel", "email").order("recorded_at", { ascending: false }).order("id").range(a, b)),
    fetchAll((a, b) => db.from("bookings").select("contact_id,starts_at").eq("is_test", false).not("contact_id", "is", null).not("status", "in", "(cancelled,no_show)")
      .lt("starts_at", now).order("starts_at", { ascending: false }).order("id").range(a, b)),
    fetchAll((a, b) => db.from("opportunities").select("contact_id").eq("kind", "event").not("contact_id", "is", null).order("id").range(a, b)),
  ]);
  const consent = new Map<string, boolean>();
  consents.forEach((c) => { if (!consent.has(c.contact_id)) consent.set(c.contact_id, c.status === "granted"); }); // vale l'ultima registrazione
  const visits = new Map<string, { n: number; last: string }>();
  bookings.forEach((b) => { const v = visits.get(b.contact_id as string); if (v) v.n++; else visits.set(b.contact_id as string, { n: 1, last: romeDayKey(b.starts_at as string) }); });
  const events = new Set(leads.map((l) => l.contact_id));
  return contacts.map((c) => ({
    id: c.id, name: c.display_name ?? "Senza nome", first_name: c.first_name, email: c.email, phone: c.phone, birthday: c.birthday, preferences: c.sim_preferences,
    tags: ((c.contact_tags as unknown as { tags: { name: string } | null }[]) ?? []).flatMap((x) => (x.tags ? [x.tags.name] : [])),
    consent: consent.get(c.id) ?? false, sessions: visits.get(c.id)?.n ?? 0, last_visit: visits.get(c.id)?.last ?? null, event_lead: events.has(c.id),
  }));
}
