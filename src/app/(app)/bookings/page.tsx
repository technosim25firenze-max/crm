import Link from "@/components/nav-link";
import { createClient } from "@/lib/supabase/server";
import { getProfile } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { Card, EmptyState, PageHeader, Tabs } from "@/components/ui";
import { ActionMenu, menuItemClass } from "@/components/action-menu";
import { ConfirmButton } from "@/components/forms";
import { EditBookingButton, LinkContactButton, NewBookingButton } from "@/components/booking-forms";
import { RecordPaymentButton } from "@/components/finance-forms";
import { AgendaList } from "@/components/agenda-list";
import { deleteManualBooking, setBookingStatus } from "@/lib/actions/bookings";
import { loadAgenda, type AgendaItem } from "@/lib/agenda";
import { loadBookingFormData } from "@/lib/booking-data";
import { romeDayKey, romeMidnightUtc, romeToday, toRomeLocalInput } from "@/lib/format";
import { splitStored } from "@/lib/money";
import { t } from "@/lib/i18n/it";

export const metadata = { title: t.nav.bookings };

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ when?: string; type?: string; test?: string }> }) {
  const sp = await searchParams;
  const past = sp.when === "past";
  const type = sp.type === "session" || sp.type === "event" ? sp.type : null;
  const tests = sp.test === "1";
  const me = await getProfile();
  const supabase = await createClient();
  const td = romeToday();
  const [all, form, { data: unlinked }] = await Promise.all([
    loadAgenda(supabase, { from: romeMidnightUtc(td.y, td.m, td.d), past, tests }),
    loadBookingFormData(supabase),
    supabase.from("bookings").select("id,customer_name,customer_email,customer_phone,starts_at").is("contact_id", null).eq("is_test", false).order("starts_at", { ascending: false }).limit(20),
  ]);
  const items = type ? all.filter((i) => i.type === type) : all;
  const finance = can(me.role, "payments.record"), manage = can(me.role, "bookings.manage");
  const href = (over: { when?: boolean; type?: string | null; test?: boolean }) => {
    const q = new URLSearchParams();
    if (over.when ?? past) q.set("when", "past");
    const ty = over.type === undefined ? type : over.type;
    if (ty) q.set("type", ty);
    if (over.test ?? tests) q.set("test", "1");
    return `/bookings${q.size ? `?${q}` : ""}`;
  };

  const menu = (i: AgendaItem) => {
    const b = i.booking;
    if (!b || (!finance && !manage)) return <span className="w-8" />;
    const manual = b.source === "manual";
    return (
      <ActionMenu size="sm">
        {finance && <RecordPaymentButton menu preset={{ booking_id: b.id, contact: b.contact_id ? { id: b.contact_id, name: i.title } : null }} />}
        {manage && manual && (
          <EditBookingButton menu {...form} canPay={finance} def={{ id: b.id, service_name: b.service_name, resource_name: b.resource_name, starts_local: toRomeLocalInput(new Date(b.starts_at)),
            duration: b.ends_at ? Math.round((new Date(b.ends_at).getTime() - new Date(b.starts_at).getTime()) / 60000) : 60, participants: b.participants,
            total: splitStored(b.total_cents, b.vat_cents).net, total_vat: splitStored(b.total_cents, b.vat_cents).vat, status: b.status === "cancelled" ? "confirmed" : b.status, notes: b.notes, staff_notes: b.staff_notes }} />
        )}
        {manage && manual && (["completed", "no_show", "confirmed"] as const).filter((s) => s !== b.status).map((s) => (
          <form key={s} action={setBookingStatus.bind(null, b.id, s)}><button type="submit" className={menuItemClass}>{t.bookingsPage.markAs} {t.bookingStatus[s].toLowerCase()}</button></form>
        ))}
        {manage && manual && b.status !== "cancelled" && <ConfirmButton menu label={t.bookingsPage.cancelBooking} title={t.bookingsPage.cancelBooking} body={t.bookingsPage.cancelBody} action={setBookingStatus.bind(null, b.id, "cancelled")} />}
        {manual && can(me.role, "contacts.archive") && <ConfirmButton menu label={t.bookingsPage.deleteBooking} title={t.bookingsPage.deleteBooking} body={t.bookingsPage.deleteBody} action={deleteManualBooking.bind(null, b.id)} />}
      </ActionMenu>
    );
  };
  const pill = (on: boolean) => `rounded-full border px-3 py-1 ${on ? "border-foreground bg-foreground text-background" : "border-border text-muted hover:text-foreground"}`;

  return (
    <>
      <PageHeader title={t.nav.bookings} subtitle="Sessioni prenotate ed eventi con una data." actions={manage ? <NewBookingButton resources={form.resources} canPay={finance} /> : undefined} />
      <Tabs items={[{ href: href({ when: false }), label: "In programma", active: !past }, { href: href({ when: true }), label: "Passati", active: past }]} />
      <div className="mb-4 flex flex-wrap items-center gap-1.5 text-[13px]">
        {([[null, "Tutto"], ["session", "Sessioni"], ["event", "Eventi"]] as const).map(([k, label]) => <Link key={label} href={href({ type: k })} className={pill(type === k)}>{label}</Link>)}
        <Link href={href({ test: !tests })} className="ml-auto text-xs text-muted underline-offset-2 hover:underline">{tests ? "Nascondi prenotazioni di prova" : "Mostra prenotazioni di prova"}</Link>
      </div>
      {manage && !!unlinked?.length && (
        <details className="mb-4 rounded-card border border-border bg-warning-soft px-4 py-3 text-sm">
          <summary className="cursor-pointer font-medium">{unlinked.length === 20 ? "20 o più" : unlinked.length} prenotazioni non collegate a un cliente</summary>
          <ul className="mt-2 divide-y divide-border">
            {unlinked.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-3 py-2">
                <Link href={`/bookings/${b.id}`} className="min-w-0 truncate hover:underline">{b.customer_name ?? "—"} <span className="text-muted">· {romeDayKey(b.starts_at).split("-").reverse().join("/")}</span></Link>
                <LinkContactButton id={b.id} suggest={b.customer_email ?? b.customer_name ?? undefined}
                  seed={{ first_name: b.customer_name?.split(" ")[0], last_name: b.customer_name?.split(" ").slice(1).join(" "), email: b.customer_email ?? undefined, phone: b.customer_phone ?? undefined }} />
              </li>
            ))}
          </ul>
        </details>
      )}
      {items.length ? <AgendaList items={items} today={romeDayKey(new Date())} actions={menu} /> : <Card><EmptyState title={past ? "Niente nel passato." : "Niente in programma."} /></Card>}
    </>
  );
}
