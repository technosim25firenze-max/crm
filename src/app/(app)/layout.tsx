import { getProfile } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { Sidebar, type NavItem } from "@/components/sidebar";
import { Topbar } from "@/components/topbar";
import { NavProvider, PageContent } from "@/components/nav-provider";
import { loadPeople } from "@/lib/people";
import { loadBookingFormData } from "@/lib/booking-data";
import { loadEventOptions, loadExpenseCategories } from "@/lib/options";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const profile = await getProfile();
  const supabase = await createClient();
  const canPay = can(profile.role, "payments.record");
  const [schema, team, booking, events, categories] = await Promise.all([
    supabase.from("organization_settings").select("marketing_fee_percent").single(),
    loadPeople(supabase),
    loadBookingFormData(supabase),
    canPay ? loadEventOptions(supabase) : [],
    canPay ? loadExpenseCategories(supabase) : [],
  ]);
  // Codice aggiornato ma database no: meglio dirlo chiaramente che mostrare pagine vuote.
  if (schema.error && ["42703", "PGRST204"].includes(schema.error.code)) {
    return (
      <main className="mx-auto max-w-lg space-y-3 px-6 py-24">
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">Manca un aggiornamento del database</h1>
        <p className="text-sm text-muted">In Supabase apri <strong>SQL Editor</strong>, incolla il contenuto del file <code>supabase/migrations/20261129000020_lean_crm.sql</code>, premi <strong>Run</strong> e ricarica questa pagina. I dati esistenti non vengono cancellati.</p>
      </main>
    );
  }
  const items: (NavItem & { show: boolean })[] = [
    { key: "dashboard", href: "/dashboard", match: ["/dashboard"], show: true },
    { key: "sales", href: "/sales", match: ["/sales"], show: true },
    { key: "bookings", href: "/bookings", match: ["/bookings"], show: true },
    { key: "contacts", href: "/contacts", match: ["/contacts", "/companies"], show: true },
    { key: "finance", href: "/finance", match: ["/finance"], show: can(profile.role, "finance.view") },
    { key: "marketing", href: "/marketing", match: ["/marketing"], show: can(profile.role, "consents.record") },
    { key: "settings", href: "/settings", match: ["/settings"], show: can(profile.role, "settings.view") },
  ];
  return (
    <NavProvider>
    <div className="flex min-h-screen">
      <Sidebar items={items.filter((i) => i.show)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar name={profile.full_name || profile.email} role={profile.role} quickAdd={{
          me: profile.id, team: Object.entries(team).map(([id, name]) => ({ id, name })), canPay, canBook: can(profile.role, "bookings.manage"), resources: booking.resources, events, categories,
        }} />
        <PageContent>{children}</PageContent>
      </div>
    </div>
    </NavProvider>
  );
}
