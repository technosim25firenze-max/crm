import "server-only";
import { dealTitle, romeDayKey } from "@/lib/format";
import { dealTotal } from "@/lib/marketing-fee";
import type { createClient } from "@/lib/supabase/server";

type Db = Awaited<ReturnType<typeof createClient>>;

/** Una riga di calendario: una sessione prenotata oppure un evento (confermato o ancora in trattativa). */
export interface AgendaItem {
  key: string; href: string; day: string; at: string | null; title: string; sub: string; phone: string | null; email: string | null;
  total: number | null; badge: { label: string; tone: "neutral" | "success" | "warning" | "brand" }; type: "session" | "event";
  booking?: { id: string; source: string; contact_id: string | null; customer_name: string | null; customer_email: string | null; customer_phone: string | null; status: string; resource_name: string | null; service_name: string | null; starts_at: string; ends_at: string | null; participants: number | null; vat_cents: number | null; total_cents: number | null; notes: string | null; staff_notes: string | null };
}

const timeFmt = new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit" });
const STATUS = { pending: ["In attesa", "warning"], completed: ["Completata", "success"], cancelled: ["Annullata", "brand"], no_show: ["Non presentato", "brand"] } as const;
const PAY = { paid: ["Pagata", "success"], partially_paid: ["Pagata in parte", "warning"], unpaid: ["Da pagare", "warning"], failed: ["Pagamento fallito", "brand"], refunded: ["Rimborsata", "neutral"], partially_refunded: ["Rimborsata in parte", "neutral"] } as const;

/** Da `from` in avanti (o indietro con `past`), fino al giorno `toDay` compreso. */
export async function loadAgenda(db: Db, { from, past = false, toDay, tests = false }: { from: Date; past?: boolean; toDay?: string; tests?: boolean }): Promise<AgendaItem[]> {
  const fromDay = romeDayKey(from);
  let b = db.from("bookings").select("id,source,is_test,contact_id,customer_name,customer_email,customer_phone,service_name,resource_name,starts_at,ends_at,participants,notes,staff_notes,vat_cents,status,payment_status,total_cents,contacts(phone,email,display_name)")
    .order("starts_at", { ascending: !past }).limit(200);
  if (!tests) b = b.eq("is_test", false);
  b = past ? b.lt("starts_at", from.toISOString()) : b.gte("starts_at", from.toISOString());
  if (toDay) b = b.lt("starts_at", new Date(Date.parse(`${toDay}T23:59:59Z`)).toISOString());
  let e = db.from("opportunities").select("id,name,event_date,event_type,attendees,location,expected_value_cents,agreed_value_cents,catering_mode,catering_cents,companies(name,phone,email),contacts(display_name,phone,email),pipeline_stages!inner(name,kind)")
    .is("booking_id", null).not("event_date", "is", null).neq("pipeline_stages.kind", "lost").order("event_date", { ascending: !past }).limit(200);
  e = past ? e.lt("event_date", fromDay) : e.gte("event_date", fromDay);
  if (toDay) e = e.lte("event_date", toDay);
  const [{ data: bookings }, { data: events }] = await Promise.all([b, e]);

  type Party = { name?: string; display_name?: string; phone: string | null; email: string | null };
  const items: AgendaItem[] = [
    ...(bookings ?? []).map((x): AgendaItem => {
      const c = x.contacts as unknown as Party | null;
      const [label, tone] = STATUS[x.status as keyof typeof STATUS] ?? PAY[x.payment_status as keyof typeof PAY] ?? ["—", "neutral"];
      return {
        key: `b${x.id}`, href: `/bookings/${x.id}`, day: romeDayKey(x.starts_at), at: timeFmt.format(new Date(x.starts_at)), type: "session",
        title: c?.display_name ?? x.customer_name ?? "Cliente non indicato",
        sub: [x.service_name ?? "Sessione", x.resource_name, x.participants ? `${x.participants} pers.` : null, x.is_test ? "PROVA" : null].filter(Boolean).join(" · "),
        phone: c?.phone ?? x.customer_phone, email: c?.email ?? x.customer_email, total: x.total_cents, badge: { label, tone }, booking: x,
      };
    }),
    ...(events ?? []).map((x): AgendaItem => {
      const c = x.contacts as unknown as Party | null, co = x.companies as unknown as Party | null;
      const st = x.pipeline_stages as unknown as { name: string; kind: string };
      return {
        key: `e${x.id}`, href: `/sales/${x.id}`, day: x.event_date!, at: null, type: "event", title: dealTitle(co?.name, c?.display_name, x.name),
        sub: [x.event_type?.replace(/_/g, " ") ?? "Evento", x.attendees ? `${x.attendees} pers.` : null, x.location ?? "In sede", x.catering_mode !== "none" ? "Catering" : null].filter(Boolean).join(" · "),
        phone: c?.phone ?? co?.phone ?? null, email: c?.email ?? co?.email ?? null, total: dealTotal({ value_cents: x.agreed_value_cents ?? x.expected_value_cents, catering_mode: x.catering_mode, catering_cents: x.catering_cents }),
        badge: { label: st.name, tone: st.kind === "won" ? "success" : "warning" },
      };
    }),
  ];
  // Nello stesso giorno: prima gli eventi, poi le sessioni in ordine di orario.
  return items.sort((x, y) => (past ? y.day.localeCompare(x.day) : x.day.localeCompare(y.day)) || (x.at ?? "").localeCompare(y.at ?? ""));
}
