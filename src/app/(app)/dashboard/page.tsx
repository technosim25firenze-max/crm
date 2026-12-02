import Link from "@/components/nav-link";
import { createClient } from "@/lib/supabase/server";
import { getProfile } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { Euro, Hourglass, Receipt, TrendingUp } from "lucide-react";
import { Badge, Card, PageHeader } from "@/components/ui";
import { Stat } from "@/components/stat";
import { TrendChart } from "@/components/charts";
import { ContactActions } from "@/components/contact-actions";
import { TaskList, type TaskItem } from "@/components/task-list";
import { AgendaList } from "@/components/agenda-list";
import { loadAgenda } from "@/lib/agenda";
import { loadPeople } from "@/lib/people";
import { loadLedger, loadOutstanding } from "@/lib/money-data";
import { loadFeeSettings } from "@/lib/settings";
import { growthPercent, lastMonths, periodResult } from "@/lib/finance";
import { upcomingBirthdays, personalize } from "@/lib/audience";
import { addDays, relativeDay } from "@/lib/leads";
import { cardStaleness } from "@/lib/staleness";
import { dealTitle, formatDate, formatEuro, monthName, romeDayKey, romeMidnightUtc, romeToday } from "@/lib/format";
import { CopyButton } from "@/components/copy-button";
import { CHANNELS, type Channel } from "@/lib/channels";
import { t } from "@/lib/i18n/it";

export const metadata = { title: t.nav.dashboard };

function Section({ title, count, href, children }: { title: string; count?: number; href?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold">{title}{count ? <span className="ml-1.5 font-normal text-muted">{count}</span> : null}</h2>
        {href && <Link href={href} className="text-xs text-muted hover:text-foreground">{t.dashboard.tasksAll}</Link>}
      </div>
      {children}
    </section>
  );
}
const Nothing = ({ children }: { children: React.ReactNode }) => <Card className="px-4 py-6 text-center text-sm text-muted">{children}</Card>;

/** Cosa fare oggi: attività, lead da sentire, agenda, soldi in sospeso e compleanni. */
export default async function TodayPage({ searchParams }: { searchParams: Promise<{ who?: string }> }) {
  const everyone = (await searchParams).who === "all";
  const me = await getProfile();
  const finance = can(me.role, "finance.view");
  const supabase = await createClient();
  const today = romeDayKey(new Date());
  const td = romeToday();

  let tasksQuery = supabase.from("tasks").select("id,title,due_date,priority,done_at,assigned_to,contact_id,opportunity_id,contacts(display_name),opportunities(name,companies(name),contacts(display_name))")
    .is("done_at", null).order("due_date", { ascending: true, nullsFirst: false }).limit(200);
  if (!everyone) tasksQuery = tasksQuery.eq("assigned_to", me.id);

  const [{ data: taskRows }, people, { data: leadRows }, agenda, { data: birthdayRows }] = await Promise.all([
    tasksQuery,
    loadPeople(supabase),
    supabase.from("opportunities").select("id,name,channel,created_at,last_contact_at,companies(name,phone,email),contacts(display_name,phone,email),pipeline_stages!inner(name,kind,position),tasks(due_date,done_at)")
      .eq("kind", "event").eq("pipeline_stages.kind", "open").order("created_at", { ascending: false }).limit(500),
    loadAgenda(supabase, { from: romeMidnightUtc(td.y, td.m, td.d), toDay: addDays(today, 7) }),
    supabase.from("contacts").select("id,display_name,first_name,phone,email,birthday").is("archived_at", null).eq("do_not_contact", false).not("birthday", "is", null).limit(5000),
  ]);

  const team = Object.entries(people).map(([id, name]) => ({ id, name }));
  const tasks: TaskItem[] = (taskRows ?? []).map((x) => {
    const c = x.contacts as unknown as { display_name: string } | null;
    const o = x.opportunities as unknown as { name: string; companies: { name: string } | null; contacts: { display_name: string } | null } | null;
    return {
      id: x.id, title: x.title, due_date: x.due_date, priority: x.priority, done_at: x.done_at, assigned_to: x.assigned_to, assigned_name: everyone ? people[x.assigned_to ?? ""] : undefined,
      link: x.opportunity_id && o ? { href: `/sales/${x.opportunity_id}`, label: dealTitle(o.companies?.name, o.contacts?.display_name, o.name) } : x.contact_id && c ? { href: `/contacts/${x.contact_id}`, label: c.display_name } : null,
    };
  });

  // Da sentire: nuovi (prima fase) o fermi, senza un'attività programmata nel futuro.
  type Party = { name?: string; display_name?: string; phone: string | null; email: string | null };
  const leads = (leadRows ?? []).flatMap((o) => {
    const stage = o.pipeline_stages as unknown as { name: string; kind: string; position: number };
    const planned = (o.tasks as unknown as { due_date: string | null; done_at: string | null }[]).some((x) => !x.done_at && (!x.due_date || x.due_date >= today));
    const isNew = stage.position === 1, stale = cardStaleness(stage, o.last_contact_at);
    if (planned || (!isNew && !stale)) return [];
    const c = o.contacts as unknown as Party | null, co = o.companies as unknown as Party | null;
    return [{ id: o.id, title: dealTitle(co?.name, c?.display_name, o.name), phone: c?.phone ?? co?.phone, email: c?.email ?? co?.email, isNew, stale, channel: o.channel as Channel | null,
      since: romeDayKey(isNew ? o.created_at : o.last_contact_at), at: o.last_contact_at }];
  }).sort((a, b) => Number(b.isNew) - Number(a.isNew) || (a.isNew ? b.at.localeCompare(a.at) : a.at.localeCompare(b.at)));

  const birthdays = upcomingBirthdays(birthdayRows ?? [], today, 7);

  let money: React.ReactNode = null, outstanding: Awaited<ReturnType<typeof loadOutstanding>> = [];
  if (finance) {
    const ledger = await loadLedger(supabase, await loadFeeSettings(supabase));
    outstanding = await loadOutstanding(supabase, ledger.deals, ledger.payments);
    // Un solo conto per mese; il confronto col mese scorso si ferma allo stesso giorno.
    const months = lastMonths(today, 8);
    const payDays = ledger.payments.map((p) => ({ ...p, day: romeDayKey(p.paid_at) }));
    const between = (from: string, to: string) => periodResult(payDays.filter((p) => p.day >= from && p.day <= to), ledger.expenses.filter((e) => e.spent_on >= from && e.spent_on <= to));
    const history = months.map((k) => between(`${k}-01`, `${k}-31`));
    const month = between(`${today.slice(0, 7)}-01`, today);
    const previous = between(`${months.at(-2)}-01`, `${months.at(-2)}-${today.slice(8)}`);
    const costs = (r: typeof month) => r.expenses + r.feeDue;
    const vs = "rispetto a un mese fa";
    money = (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          <Stat label="Incassato nel mese" value={month.collected} format="eur" icon={Euro} tone="success" delta={growthPercent(month.collected, previous.collected)} deltaLabel={vs} sub="IVA inclusa" trend={history.map((r) => r.collected)} href="/finance?tab=payments" />
          <Stat label="Spese e compenso" value={costs(month)} format="eur" icon={Receipt} tone="warning" delta={growthPercent(costs(month), costs(previous))} deltaLabel={vs} goodWhenDown sub="Nel mese" trend={history.map(costs)} href="/finance?tab=expenses" />
          <Stat label="Risultato del mese" value={month.result} format="eur" icon={TrendingUp} tone="violet" delta={growthPercent(month.result, previous.result)} deltaLabel={vs} sub="Incassato − spese − compenso" trend={history.map((r) => r.result)} href="/finance" />
          <Stat label="Da incassare" value={outstanding.reduce((a, x) => a + x.due, 0)} format="eur" icon={Hourglass} tone="info" sub={`${outstanding.length} tra eventi e sessioni`} href="/finance" />
        </div>
        <Card className="p-5">
          <div className="mb-3 flex items-baseline justify-between gap-3"><h2 className="text-sm font-semibold">Andamento</h2><span className="text-xs text-muted">Ultimi 8 mesi, IVA inclusa</span></div>
          <TrendChart height={220} data={months.map((k, i) => ({ label: monthName(k), collected: history[i].collected, costs: costs(history[i]) }))}
            series={[{ key: "collected", label: "Incassato", color: "success" }, { key: "costs", label: "Spese e compenso", color: "warning" }]} />
        </Card>
      </div>
    );
  }

  return (
    <>
      <PageHeader title={t.nav.dashboard} subtitle={new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", weekday: "long", day: "numeric", month: "long" }).format(new Date())} />
      <div className="space-y-8">
        {money}
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-6">
            <Section title={t.tasks.title} count={tasks.length} href="/sales?view=tasks">
              <div className="flex gap-1.5 text-[13px]">
                {([false, true] as const).map((all) => <Link key={String(all)} href={all ? "/dashboard?who=all" : "/dashboard"} className={`rounded-full border px-3 py-1 ${everyone === all ? "border-foreground bg-foreground text-background" : "border-border text-muted hover:text-foreground"}`}>{all ? t.tasks.everyone : t.tasks.mine}</Link>)}
              </div>
              {tasks.length ? <TaskList tasks={tasks} path="/dashboard" team={team} /> : <Nothing>Nessuna attività aperta.</Nothing>}
            </Section>
            <Section title="Lead da sentire" count={leads.length} href="/sales">
              {leads.length ? (
                <Card>
                  <ul className="divide-y divide-border">
                    {leads.slice(0, 15).map((l) => (
                      <li key={l.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                        <Link href={`/sales/${l.id}`} className="min-w-0 flex-1">
                          <span className="block truncate font-medium hover:underline">{l.title}</span>
                          <span className="flex items-center gap-1.5 text-xs text-muted">
                            {l.isNew ? <Badge tone="brand">Nuovo</Badge> : <Badge tone={l.stale === "late" ? "brand" : "warning"}>Fermo</Badge>}
                            {l.channel && CHANNELS[l.channel]} · {relativeDay(l.since, today)}
                          </span>
                        </Link>
                        <ContactActions phone={l.phone} email={l.email} compact />
                      </li>
                    ))}
                  </ul>
                </Card>
              ) : <Nothing>Tutti i lead sono seguiti.</Nothing>}
            </Section>
          </div>
          <div className="space-y-6">
            <Section title="Prossimi 7 giorni" count={agenda.length} href="/bookings">
              {agenda.length ? <AgendaList items={agenda} today={today} /> : <Nothing>Niente in programma.</Nothing>}
            </Section>
            {finance && outstanding.length > 0 && (
              <Section title="Da incassare" count={outstanding.length} href="/finance">
                <Card><ul className="divide-y divide-border">{outstanding.slice(0, 8).map((x) => (
                  <li key={x.key}><Link href={x.href} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-hover">
                    <span className="min-w-0"><span className="block truncate font-medium">{x.label}</span>{x.date && <span className="text-xs text-muted">{formatDate(x.date)}</span>}</span>
                    <span className="shrink-0 font-medium tabular-nums">{formatEuro(x.due)}</span></Link></li>))}
                </ul></Card>
              </Section>
            )}
            {birthdays.length > 0 && (
              <Section title="Compleanni" count={birthdays.length}>
                <Card><ul className="divide-y divide-border">{birthdays.map((b) => {
                  return (
                    <li key={b.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                      <span><Link href={`/contacts/${b.id}`} className="font-medium hover:underline">{b.display_name}</Link><span className="ml-2 text-xs text-muted">{b.in_days === 0 ? "oggi" : b.in_days === 1 ? "domani" : `tra ${b.in_days} g`}</span></span>
                      <span className="flex items-center gap-1.5">
                        <CopyButton text={personalize("Ciao {nome}, tanti auguri da TechnoSim25! 🏁", b.first_name)} label="Copia il messaggio di auguri">Auguri</CopyButton>
                        <ContactActions phone={b.phone} email={b.email} compact />
                      </span>
                    </li>
                  );
                })}</ul></Card>
              </Section>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
