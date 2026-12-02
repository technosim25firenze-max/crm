import { ClickRow } from "@/components/click-row";
import Link from "@/components/nav-link";
import { createClient } from "@/lib/supabase/server";
import { getProfile } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { redirect } from "next/navigation";
import { ContactActions } from "@/components/contact-actions";
import { TaskList, type TaskItem } from "@/components/task-list";
import { loadPeople } from "@/lib/people";
import { dealTotal } from "@/lib/marketing-fee";
import { relativeDay } from "@/lib/leads";
import { Kanban, type KItem } from "@/components/kanban";
import { EditOpportunityButton, NewOpportunityButton } from "@/components/opportunity-form";
import { ActionMenu, menuItemClass } from "@/components/action-menu";
import { ConfirmButton } from "@/components/forms";
import { deleteOpportunity, duplicateOpportunity } from "@/lib/actions/sales";
import { cardStaleness } from "@/lib/staleness";
import { leadDueCents, opportunityCollectedCents } from "@/lib/finance";
import { CollectDueButton } from "@/components/collect-button";
import { PIPELINE_KIND, parseKind, type OppKind } from "@/lib/pipelines";
import { dealTitle, formatDate, formatEuro, formatNumber, humanizeKey, romeDayKey } from "@/lib/format";
import { t } from "@/lib/i18n/it";

export const metadata = { title: t.sales.title };

type Party = { display_name?: string; name?: string; phone: string | null; email: string | null };
type Search = { tab?: string; view?: string; kind?: string };

/** Attività di tutti i lead, con il collegamento alla scheda. */
async function loadLeadTasks(supabase: Awaited<ReturnType<typeof createClient>>) {
  const base = () => supabase.from("tasks").select("id,title,due_date,priority,done_at,assigned_to,opportunity_id,opportunities(name,companies(name),contacts(display_name))").not("opportunity_id", "is", null);
  const [open, done, people] = await Promise.all([
    base().is("done_at", null).order("due_date", { ascending: true, nullsFirst: false }).limit(500),
    base().not("done_at", "is", null).order("done_at", { ascending: false }).limit(20),
    loadPeople(supabase),
  ]);
  const tasks: TaskItem[] = [...(open.data ?? []), ...(done.data ?? [])].map((x) => {
    const o = x.opportunities as unknown as { name: string; companies: { name: string } | null; contacts: { display_name: string } | null } | null;
    return {
      id: x.id, title: x.title, due_date: x.due_date, priority: x.priority, done_at: x.done_at, assigned_to: x.assigned_to, assigned_name: people[x.assigned_to ?? ""],
      link: o ? { href: `/sales/${x.opportunity_id}`, label: dealTitle(o.companies?.name, o.contacts?.display_name, o.name) } : null,
    };
  });
  return { tasks, team: Object.entries(people).map(([id, name]) => ({ id, name })) };
}

export default async function SalesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  if (sp.tab === "tasks") redirect("/dashboard"); // le attività ora stanno in "Oggi"
  const me = await getProfile();
  const supabase = await createClient();

  const kind = parseKind(sp.kind);
  const view = sp.view === "list" ? "list" : sp.view === "tasks" ? "tasks" : "kanban";
  const finance = can(me.role, "payments.record");
  const canDelete = can(me.role, "contacts.archive");
  const { data: pipe } = await supabase.from("pipelines").select("id").eq("kind", PIPELINE_KIND[kind]).single();
  const [{ data: stages }, { data: opps }, { data: companies }, { data: openTasks }, { data: pays }] = await Promise.all([
    supabase.from("pipeline_stages").select("id,name,kind,position").eq("pipeline_id", pipe?.id ?? "").order("position"),
    (() => {
      return supabase.from("opportunities").select("id,name,kind,event_type,attendees,event_date,company_id,contact_id,last_contact_at,stage_id,channel,location,catering_mode,catering_cents,expected_value_cents,agreed_value_cents,vat_cents,source,contacts(display_name,phone,email),companies(name,phone,email),bookings(source,paid_cents,status,total_cents)")
        .eq("pipeline_id", pipe?.id ?? "").order("created_at", { ascending: false }).limit(500);
    })(),
    supabase.from("companies").select("id,name").is("archived_at", null).order("name").limit(500),
    // Attività aperte dei lead, la più urgente per prima: sulla scheda compare la prossima.
    supabase.from("tasks").select("opportunity_id,title,due_date").is("done_at", null).not("opportunity_id", "is", null).order("due_date", { ascending: true, nullsFirst: false }).limit(1000),
    // Gli incassi li vedono solo owner/admin (RLS): per gli altri la lista resta vuota e la scheda non mostra l'incassato.
    finance ? supabase.from("payments").select("opportunity_id,kind,amount_cents,source").not("opportunity_id", "is", null).limit(5000) : Promise.resolve({ data: null }),
  ]);
  const paysByOpp = new Map<string, { kind: string; amount_cents: number; source: string }[]>();
  (pays ?? []).forEach((p) => paysByOpp.set(p.opportunity_id as string, [...(paysByOpp.get(p.opportunity_id as string) ?? []), p as { kind: string; amount_cents: number; source: string }]));
  const nextTask = new Map<string, { title: string; due_date: string | null }>();
  (openTasks ?? []).forEach((x) => { if (!nextTask.has(x.opportunity_id as string)) nextTask.set(x.opportunity_id as string, x); });
  const today = romeDayKey(new Date());
  // Vista "Attività": tutte quelle collegate a un lead (di entrambi i tipi), aperte e ultime completate.
  const leadTasks = view === "tasks" ? await loadLeadTasks(supabase) : null;
  const stageList = (stages ?? []) as { id: string; name: string; kind: "open" | "won" | "lost" }[];
  const kindOf = Object.fromEntries(stageList.map((s) => [s.id, s.kind]));
  const totalOf = (o: NonNullable<typeof opps>[number]) => dealTotal({ value_cents: o.agreed_value_cents ?? o.expected_value_cents, catering_mode: o.catering_mode, catering_cents: o.catering_cents });
  const menuFor = (o: NonNullable<typeof opps>[number], size?: "sm" | "md") => {
    const c = o.contacts as unknown as { display_name: string } | null;
    const bk = o.bookings as unknown as { source: string; status: string; total_cents: number | null; paid_cents: number } | null;
    const due = finance ? leadDueCents({ won: kindOf[o.stage_id] === "won", totalCents: totalOf(o), booking: bk }, paysByOpp.get(o.id) ?? []) : 0;
    return (
      <ActionMenu size={size ?? "sm"}>
        <CollectDueButton opportunityId={o.id} name={c?.display_name ?? o.name} due={due} />
        <EditOpportunityButton menu companies={companies ?? []}
          def={{ id: o.id, name: o.name, kind: o.kind as OppKind, contact: o.contact_id && c ? { id: o.contact_id, name: c.display_name } : null, company_id: o.company_id,
            value_cents: o.agreed_value_cents ?? o.expected_value_cents, vat_cents: o.vat_cents, attendees: o.attendees, event_date: o.event_date, event_type: o.event_type, source: o.source,
            channel: o.channel, location: o.location, catering_mode: o.catering_mode, catering_cents: o.catering_cents }} />
        <form action={duplicateOpportunity.bind(null, o.id)}><button type="submit" className={menuItemClass}>{t.sales.duplicate}</button></form>
        {canDelete && !bk && <ConfirmButton menu label={t.common.delete} title={t.sales.deleteTitle} body={t.sales.deleteBody} action={deleteOpportunity.bind(null, o.id)} />}
      </ActionMenu>
    );
  };
  const items: KItem[] = (opps ?? []).map((o) => {
    const c = o.contacts as unknown as Party | null, co = o.companies as unknown as Party | null;
    const bk = o.bookings as unknown as { source: string; paid_cents: number } | null;
    const task = nextTask.get(o.id);
    return {
      id: o.id, menu: menuFor(o), title: co?.name ?? c?.display_name ?? o.name, person: c?.display_name ?? null,
      // Si contatta la persona di riferimento; i recapiti dell'azienda solo se la persona non li ha.
      phone: c?.phone ?? co?.phone ?? null, email: c?.email ?? co?.email ?? null,
      event: humanizeKey(o.event_type), event_date: o.event_date, attendees: o.attendees, stage_id: o.stage_id,
      value_cents: o.agreed_value_cents ?? o.expected_value_cents, vat_cents: o.vat_cents, total_cents: totalOf(o),
      collected_cents: finance && (o.agreed_value_cents ?? 0) > 0 ? opportunityCollectedCents(paysByOpp.get(o.id) ?? [], bk) : null,
      stale: cardStaleness(stageList.find((s) => s.id === o.stage_id), o.last_contact_at),
      last_contact_at: o.last_contact_at, last_contact_day: romeDayKey(o.last_contact_at), next_task: task?.title ?? null, next_due: task?.due_date ?? null,
    };
  });
  const open = items.filter((i) => kindOf[i.stage_id] === "open");
  const openValue = open.reduce((a, i) => a + (i.total_cents ?? 0), 0);
  const link = (over: Record<string, string | null>) => {
    const q = new URLSearchParams(); const cur: Record<string, string | null> = { kind: kind === "individual" ? "individual" : null, view: view === "kanban" ? null : view, ...over };
    Object.entries(cur).forEach(([k, v]) => v && q.set(k, v));
    return `/sales${q.size ? `?${q}` : ""}`;
  };

  const pill = (on: boolean) => `rounded-full border px-3 py-1 ${on ? "border-foreground bg-foreground text-background" : "border-border text-muted hover:text-foreground"}`;
  return (
    <>
      <PageHeader title={t.sales.title}
        subtitle={`${formatNumber(open.length)} ${t.sales.open.toLowerCase()} · ${t.sales.pipelineValue}: ${formatEuro(openValue)}`}
        actions={<NewOpportunityButton companies={companies ?? []} kind={kind} />} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-sm">
        <div className="flex gap-1">
          {view !== "tasks" && (["event", "individual"] as const).map((k) => <Link key={k} href={link({ kind: k === "individual" ? "individual" : null })} className={pill(kind === k)}>{t.sales.kinds[k]}</Link>)}
        </div>
        <div className="flex gap-1">
          {(["kanban", "list", "tasks"] as const).map((v) => <Link key={v} href={link({ view: v === "kanban" ? null : v })} className={`rounded-control px-3 py-1 ${view === v ? "bg-foreground text-background" : "text-muted hover:text-foreground"}`}>{v === "kanban" ? t.sales.kanban : v === "list" ? t.sales.list : t.tasks.title}</Link>)}
        </div>
      </div>
      {leadTasks ? (
        <div className="max-w-3xl"><TaskList tasks={leadTasks.tasks} path="/sales" team={leadTasks.team} /></div>
      ) : items.length === 0 && view !== "kanban" ? (
        <Card><EmptyState title={t.sales.empty} hint={t.sales.emptyHint} /></Card>
      ) : view === "kanban" ? (
        <Kanban key={kind} board={kind} today={today} stages={stageList} initial={items} canPay={finance} />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-[13px] text-muted">
              <tr>{["Lead", t.sales.stage, "Data evento", "Prossima attività", t.sales.value, ""].map((h, i) => <th key={i} className="px-4 py-2.5 font-medium">{h}</th>)}<th className="w-12" /></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(opps ?? []).map((o, index) => {
                const st = stageList.find((s) => s.id === o.stage_id), i = items[index];
                return (
                  <ClickRow key={o.id} href={`/sales/${o.id}`}>
                    <td className="px-4 py-3"><Link href={`/sales/${o.id}`} className="font-medium hover:underline">{i.title}</Link><span className="block text-xs text-muted">{[i.person !== i.title ? i.person : null, i.event].filter(Boolean).join(" · ")}</span></td>
                    <td className="px-4 py-3"><Badge tone={st?.kind === "won" ? "success" : st?.kind === "lost" ? "brand" : "neutral"}>{st?.name}</Badge></td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted">{o.event_date ? formatDate(o.event_date) : "—"}</td>
                    <td className="px-4 py-3 text-muted">{i.next_task ? `${i.next_due ? `${relativeDay(i.next_due, today)} · ` : ""}${i.next_task}` : "—"}</td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums">{i.total_cents != null ? formatEuro(i.total_cents) : "—"}</td>
                    <td className="px-4 py-2"><ContactActions phone={i.phone} email={i.email} compact /></td>
                    <td className="px-2 py-2 text-right">{menuFor(o)}</td>
                  </ClickRow>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}
