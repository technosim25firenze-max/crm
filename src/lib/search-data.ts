import "server-only";
import { fetchAll, searchRows } from "@/lib/search";
import { dealTitle } from "@/lib/format";
import type { createClient } from "@/lib/supabase/server";

type Db = Awaited<ReturnType<typeof createClient>>;
type Named = { name: string } | null;
type CompanyLinks = { companies: Named }[] | null;

export async function findContacts(db: Db, q: string) {
  const rows = await fetchAll((from, to) => db.from("contacts").select("id,display_name,email,phone,company_contacts(companies(name))")
    .is("archived_at", null).order("display_name").order("id").range(from, to));
  return searchRows(rows, q, (c) => ({
    names: [c.display_name, ...((c.company_contacts as unknown as CompanyLinks) ?? []).map((x) => x.companies?.name)],
    other: [c.email], phones: [c.phone],
  }));
}

export async function findCompanies(db: Db, q: string) {
  const rows = await fetchAll((from, to) => db.from("companies").select("id,name,industry,city")
    .is("archived_at", null).order("name").order("id").range(from, to));
  return searchRows(rows, q, (c) => ({ names: [c.name], other: [c.industry, c.city] }));
}

/** Trattative (eventi e individuali): per nome, contatto, azienda, tipo di evento, email e telefono del contatto. */
export async function findDeals(db: Db, q: string) {
  const rows = await fetchAll((from, to) => db.from("opportunities").select("id,name,event_type,contacts(display_name,email,phone),companies(name),pipeline_stages(name)")
    .order("created_at", { ascending: false }).order("id").range(from, to));
  const deals = rows.map((o) => {
    const contact = o.contacts as unknown as { display_name: string | null; email: string | null; phone: string | null } | null;
    const company = (o.companies as unknown as Named)?.name;
    return { id: o.id, name: o.name, eventType: o.event_type, contact, company, stage: (o.pipeline_stages as unknown as Named)?.name,
      title: dealTitle(company, contact?.display_name, o.name) };
  });
  return searchRows(deals, q, (d) => ({
    names: [d.name, d.company, d.contact?.display_name], other: [d.eventType, d.contact?.email], phones: [d.contact?.phone],
  }));
}

export async function findBookings(db: Db, q: string) {
  const rows = await fetchAll((from, to) => db.from("bookings").select("id,customer_name,customer_email,customer_phone,service_name,starts_at,contacts(display_name)")
    .eq("is_test", false).order("starts_at", { ascending: false }).order("id").range(from, to));
  return searchRows(rows, q, (b) => ({
    names: [b.customer_name, (b.contacts as unknown as { display_name: string | null } | null)?.display_name],
    other: [b.service_name, b.customer_email], phones: [b.customer_phone],
  }));
}
