import "server-only";
import { dealTotal } from "@/lib/marketing-fee";
import { bookingOutstandingCents, outstandingCents } from "@/lib/finance";
import { fetchAll } from "@/lib/search";
import type { createClient } from "@/lib/supabase/server";

export interface Due { contact_id: string; booking_id: string | null; opportunity_id: string | null; label: string; due: number }

type Pay = { id: string; kind: string; amount_cents: number; source: string; opportunity_id: string | null; booking_id: string | null };

/** Cosa manca da incassare ai contatti indicati: sessioni prenotate ed eventi vinti (stessa regola di Soldi). */
export async function loadContactDues(db: Awaited<ReturnType<typeof createClient>>, contactIds: string[]): Promise<Due[]> {
  if (!contactIds.length) return [];
  const [bookings, { data: deals }] = await Promise.all([
    fetchAll((a, b) => db.from("bookings").select("id,contact_id,service_name,total_cents,paid_cents,source").in("contact_id", contactIds)
      .eq("is_test", false).in("status", ["pending", "confirmed", "completed"]).gt("total_cents", 0).order("starts_at").order("id").range(a, b)),
    db.from("opportunities").select("id,name,contact_id,agreed_value_cents,expected_value_cents,catering_mode,catering_cents,pipeline_stages!inner(kind)")
      .in("contact_id", contactIds).is("booking_id", null).eq("pipeline_stages.kind", "won"),
  ]);
  const columns = "id,kind,amount_cents,source,opportunity_id,booking_id";
  const bookingIds = bookings.map((x) => x.id as string), dealIds = (deals ?? []).map((x) => x.id as string);
  const [byBooking, byDeal] = await Promise.all([
    bookingIds.length ? fetchAll((a, b) => db.from("payments").select(columns).in("booking_id", bookingIds).eq("source", "manual").order("id").range(a, b)) : [],
    dealIds.length ? fetchAll((a, b) => db.from("payments").select(columns).in("opportunity_id", dealIds).order("id").range(a, b)) : [],
  ]) as [Pay[], Pay[]];
  const net = (rows: Pay[]) => rows.reduce((a, r) => a + (r.kind === "refund" ? -1 : 1) * r.amount_cents, 0);
  return [
    ...bookings.map((x) => ({ contact_id: x.contact_id as string, booking_id: x.id as string, opportunity_id: null, label: (x.service_name as string | null) ?? "Prenotazione",
      due: bookingOutstandingCents(x.total_cents, x.source === "manual" ? 0 : x.paid_cents, net(byBooking.filter((p) => p.booking_id === x.id))) })),
    ...(deals ?? []).map((d) => ({ contact_id: d.contact_id as string, booking_id: null, opportunity_id: d.id as string, label: d.name as string,
      due: outstandingCents(dealTotal({ value_cents: d.agreed_value_cents ?? d.expected_value_cents, catering_mode: d.catering_mode, catering_cents: d.catering_cents }), net(byDeal.filter((p) => p.opportunity_id === d.id))) })),
  ].filter((x) => x.due > 0);
}
