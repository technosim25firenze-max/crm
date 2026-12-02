import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getProfile } from "@/lib/auth";
import { can } from "@/lib/permissions";
import Link from "@/components/nav-link";
import { Badge, Card, PageHeader } from "@/components/ui";
import { ActionMenu, menuItemClass } from "@/components/action-menu";
import { ConfirmButton } from "@/components/forms";
import { CompanyLinkButton } from "@/components/company-link-button";
import { ContactActions } from "@/components/contact-actions";
import { InlineField } from "@/components/inline-field";
import { StageBar } from "@/components/stage-bar";
import { QuickTask, TouchComposer } from "@/components/touch-composer";
import { TaskList, type TaskItem } from "@/components/task-list";
import { Thread } from "@/components/thread";
import { DocumentsPanel } from "@/components/panels";
import { EditOpportunityButton } from "@/components/opportunity-form";
import { EditExpenseButton, NewExpenseButton, RecordPaymentButton, type ExpenseDefaults } from "@/components/finance-forms";
import { deleteExpense } from "@/lib/actions/finance";
import { loadFeeSettings } from "@/lib/settings";
import { loadExpenseCategories } from "@/lib/options";
import { dealTotal, feeApplies, feeCents } from "@/lib/marketing-fee";
import { CHANNELS, type Channel } from "@/lib/channels";
import { deleteOpportunity, duplicateOpportunity, updateOpportunityField, type OppField } from "@/lib/actions/sales";
import { updateContactField } from "@/lib/actions/contacts";
import { normalizeSource, SOURCE_CHOICES, sourceHref, sourceLabel } from "@/lib/sources";
import { loadPeople, signDocuments } from "@/lib/people";
import { buildThread } from "@/lib/thread";
import { cardStaleness } from "@/lib/staleness";
import { leadDueCents, opportunityCollectedCents, outstandingCents, type PaymentRow } from "@/lib/finance";
import { CollectDueButton } from "@/components/collect-button";
import { centsToField } from "@/lib/money";
import { dealTitle, formatDate, formatEuro, humanizeKey, romeDayKey } from "@/lib/format";
import type { OppKind } from "@/lib/pipelines";
import { t } from "@/lib/i18n/it";
import type { Activity, Doc, Note } from "@/lib/types";

type Person = { id: string; display_name: string; phone: string | null; email: string | null; source?: string; marketing_fee?: boolean | null };
type Company = { id: string; name: string; phone: string | null; email: string | null };

const CATERING = { none: "Nessuno", included: "Incluso nel valore", separate: "Preventivato a parte" } as const;

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex justify-between gap-4 border-b border-border py-2.5 text-sm last:border-0"><dt className="text-muted">{label}</dt><dd className="text-right font-medium tabular-nums">{children || "—"}</dd></div>;
}

/** Scheda di un lead: chi contattare, cosa è successo e cosa fare, evento e conti. Tutto senza cambiare pagina. */
export default async function OpportunityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await getProfile();
  const finance = can(me.role, "payments.record");
  const supabase = await createClient();

  const { data: o } = await supabase.from("opportunities")
    .select("*,pipeline_stages(name,kind),contacts(id,display_name,phone,email,source,marketing_fee),companies(id,name,phone,email),bookings(id,source,paid_cents,status,total_cents)").eq("id", id).maybeSingle();
  if (!o) notFound();
  const booking = o.bookings as unknown as { id: string; source: string; paid_cents: number; status: string; total_cents: number | null } | null;
  const stage = o.pipeline_stages as unknown as { name: string; kind: string };
  const contact = o.contacts as unknown as Person | null;
  const company = o.companies as unknown as Company | null;
  const base = `/sales/${id}`;
  const value: number | null = o.agreed_value_cents ?? o.expected_value_cents;
  const vatC: number = o.vat_cents ?? 0;
  const none = Promise.resolve({ data: [] });

  const [people, typesRes, stagesRes, companiesRes, notesRes, docsRes, tasksRes, actsRes, paysRes, feeSettings, expRes, catRes, colleaguesRes] = await Promise.all([
    loadPeople(supabase),
    supabase.from("opportunities").select("event_type").not("event_type", "is", null).limit(1000),
    supabase.from("pipeline_stages").select("id,name,kind").eq("pipeline_id", o.pipeline_id).order("position"),
    supabase.from("companies").select("id,name").is("archived_at", null).order("name").limit(500),
    supabase.from("notes").select("id,body,author_id,created_at").eq("opportunity_id", id).order("created_at", { ascending: false }),
    supabase.from("documents").select("id,title,category,url,storage_path,created_at").eq("opportunity_id", id).order("created_at", { ascending: false }),
    supabase.from("tasks").select("id,title,due_date,priority,done_at,assigned_to").eq("opportunity_id", id).order("due_date", { nullsFirst: false }),
    supabase.from("activities").select("id,type,summary,created_at,actor_id").eq("opportunity_id", id).order("created_at", { ascending: false }).limit(100),
    finance ? supabase.from("payments").select("id,kind,amount_cents,vat_rate,method,paid_at,reference,source").eq("opportunity_id", id).order("paid_at", { ascending: false }) : none,
    loadFeeSettings(supabase),
    finance ? supabase.from("expenses").select("id,spent_on,supplier,description,net_cents,vat_cents,total_cents,payment_status,category_id,opportunity_id,document_url,expense_categories(name,role)").eq("opportunity_id", id).order("spent_on", { ascending: false }) : none,
    finance ? loadExpenseCategories(supabase) : [],
    company ? supabase.from("company_contacts").select("contacts(id,display_name,phone,email,archived_at)").eq("company_id", company.id).limit(10) : none,
  ]);
  const eventTypes = [...new Set([...(typesRes.data ?? []).map((x) => x.event_type as string), ...(o.event_type ? [o.event_type] : [])])].sort((a, b) => a.localeCompare(b));
  const canModerate = can(me.role, "contacts.archive");
  const team = Object.entries(people).map(([pid, name]) => ({ id: pid, name }));
  const taskItems: TaskItem[] = (tasksRes.data ?? []).map((x) => ({ ...x, assigned_name: people[x.assigned_to ?? ""] }));
  const openTasks = taskItems.filter((x) => !x.done_at);
  const pays = (paysRes.data ?? []) as (PaymentRow & { id: string; reference: string | null; source: string })[];
  const collected = finance ? opportunityCollectedCents(pays, booking) : 0;
  const expenses = (expRes.data ?? []) as unknown as (ExpenseDefaults & { total_cents: number; expense_categories: { name: string; role: string | null } | null })[];
  // Il compenso pagato è già conteggiato come maturato: non va sommato alle altre spese.
  const spent = expenses.reduce((a, x) => a + (x.expense_categories?.role === "marketing_fee" ? 0 : x.total_cents), 0);
  const deal = { marketing_fee: o.marketing_fee, source: o.source, channel: o.channel, value_cents: value, catering_mode: o.catering_mode, catering_cents: o.catering_cents };
  const total = dealTotal(deal);
  const hasFee = feeApplies(deal, contact);
  const platform = booking && booking.source !== "manual" && booking.paid_cents > 0 ? [{ kind: "payment", amount_cents: booking.paid_cents, vat_rate: 22 }] : [];
  const fee = [...(booking && booking.source !== "manual" ? [...platform, ...pays.filter((p) => p.source === "manual")] : pays)].reduce((a, p) => a + feeCents({ ...p, vat_rate: Number(p.vat_rate) }, deal, contact, feeSettings), 0);
  const docs = (docsRes.data ?? []) as Doc[];
  const signed = await signDocuments(supabase, docs);
  const others = (colleaguesRes.data ?? []).map((x) => (x as unknown as { contacts: (Person & { archived_at: string | null }) | null }).contacts)
    .filter((p): p is Person & { archived_at: string | null } => !!p && !p.archived_at && p.id !== contact?.id);
  const today = romeDayKey(new Date());
  const hoursVal = o.duration_minutes ? String(o.duration_minutes / 60).replace(".", ",") : "";
  const thread = buildThread({ notes: (notesRes.data ?? []) as Note[], payments: pays, activities: (actsRes.data ?? []) as Activity[], leadCreatedAt: o.created_at });
  const stale = cardStaleness(stage, o.last_contact_at);
  const save = (field: OppField) => updateOpportunityField.bind(null, id, field);
  const title = dealTitle(company?.name, contact?.display_name, o.name);
  const edit = (
    <EditOpportunityButton menu companies={companiesRes.data ?? []}
      def={{ id, name: o.name, kind: o.kind as OppKind, contact: contact ? { id: contact.id, name: contact.display_name } : null, company_id: o.company_id, value_cents: value, vat_cents: o.vat_cents,
        attendees: o.attendees, event_date: o.event_date, event_type: o.event_type, source: o.source, channel: o.channel, location: o.location, catering_mode: o.catering_mode, catering_cents: o.catering_cents }} />
  );

  return (
    <>
      <PageHeader back={{ href: o.kind === "individual" ? "/sales?kind=individual" : "/sales", label: t.sales.title }} title={title}
        actions={
          <ActionMenu>
            {finance && <CollectDueButton opportunityId={id} name={title} due={leadDueCents({ won: stage.kind === "won", totalCents: total, booking }, pays)} />}
            {edit}
            <CompanyLinkButton menu opportunityId={id} company={company} />
            <form action={duplicateOpportunity.bind(null, id)}><button type="submit" className={menuItemClass}>{t.sales.duplicate}</button></form>
            {canModerate && !booking && <ConfirmButton menu label={t.common.delete} title={t.sales.deleteTitle} body={t.sales.deleteBody} action={deleteOpportunity.bind(null, id)} />}
          </ActionMenu>
        } />
      <div className="-mt-5 mb-3 flex flex-wrap items-center gap-2 text-sm text-muted">
        {stale && <Badge tone={stale === "late" ? "brand" : "warning"}>{t.detail.stale[stale]}</Badge>}
        {o.lost_reason && <Badge>{t.sales.lostReason}: {o.lost_reason}</Badge>}
        {booking && <Link href={`/bookings/${booking.id}`} className="underline">{t.sales.fromBooking}</Link>}
      </div>
      <StageBar id={id} name={title} totalCents={value} vatCents={o.vat_cents} canPay={finance}
        stages={(stagesRes.data ?? []) as { id: string; name: string; kind: string }[]} current={o.stage_id} />

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Su schermi piccoli l'ordine è: contatto, attività, registrazione, evento, conti. */}
        <div className="contents lg:col-span-2 lg:block lg:space-y-4">
          <Card className="order-1 p-5">
            {contact ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <Link href={`/contacts/${contact.id}`} className="text-base font-semibold hover:underline">{contact.display_name}</Link>
                  </div>
                  <ContactActions phone={contact.phone ?? company?.phone} email={contact.email ?? company?.email} />
                </div>
                <dl className="mt-3 border-t border-border">
                  <InlineField key={`p${contact.phone}`} label={t.contacts.phone} type="tel" placeholder="Aggiungi telefono" value={contact.phone ?? ""} display={contact.phone ? <span className="text-base tabular-nums">{contact.phone}</span> : <span className="text-brand">Aggiungi</span>}
                    action={updateContactField.bind(null, contact.id, "phone", base)} />
                  <InlineField key={`e${contact.email}`} label={t.contacts.email} type="email" placeholder="Aggiungi email" value={contact.email ?? ""} display={contact.email ?? <span className="text-brand">Aggiungi</span>}
                    action={updateContactField.bind(null, contact.id, "email", base)} />
                </dl>
              </>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-medium">{t.sales.noContact}</p>
                  <p className="text-sm text-muted">Scegli “{t.common.edit}” dal menu per collegare la persona da contattare.</p>
                </div>
                {company && <ContactActions phone={company.phone} email={company.email} />}
              </div>
            )}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-sm">
              <span className="text-muted">{t.sales.company}: {company ? <Link href={`/companies/${company.id}`} className="font-medium text-foreground hover:underline">{company.name}</Link> : "nessuna"}</span>
              <CompanyLinkButton opportunityId={id} company={company} />
            </div>
            {others.length > 0 && (
              <ul className="mt-3 space-y-2 border-t border-border pt-3">
                {others.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span><Link href={`/contacts/${p.id}`} className="font-medium hover:underline">{p.display_name}</Link><span className="text-muted"> {[p.phone, p.email].filter(Boolean).join(" · ")}</span></span>
                    <ContactActions phone={p.phone} email={p.email} compact />
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <div className="order-3">
            <Thread parent={{ opportunity_id: id }} items={thread} people={people} userId={me.id} canModerate={canModerate} composer={<TouchComposer opportunityId={id} today={today} />} />
          </div>
        </div>

        <div className="contents lg:block lg:space-y-4">
          <section className="order-2 space-y-2">
            <h2 className="text-sm font-semibold">{t.tasks.title}</h2>
            <QuickTask opportunityId={id} today={today} />
            <TaskList tasks={openTasks} path={base} team={team} empty={false} />
            {taskItems.length > openTasks.length && (
              <details>
                <summary className="cursor-pointer text-[13px] text-muted">{t.tasks.done} ({taskItems.length - openTasks.length})</summary>
                <div className="mt-2"><TaskList tasks={taskItems.filter((x) => x.done_at)} path={base} team={team} /></div>
              </details>
            )}
          </section>
          <Card className="order-4 px-5 py-2">
            <dl>
              <InlineField key={`c${o.channel}`} label="Contattato via" type="select" value={o.channel ?? ""} options={[{ value: "", label: "—" }, ...Object.entries(CHANNELS).map(([value, label]) => ({ value, label }))]} display={o.channel ? CHANNELS[o.channel as Channel] : null} action={save("channel")} />
              <InlineField key={`t${o.event_type}`} label={t.sales.eventType} type="combo" options={eventTypes.map((v) => ({ value: v, label: humanizeKey(v) ?? v }))} value={o.event_type ?? ""} display={humanizeKey(o.event_type)} action={save("event_type")} />
              <InlineField key={`d${o.event_date}`} label={t.sales.eventDate} type="date" value={o.event_date ?? ""} display={o.event_date ? formatDate(o.event_date) : null} action={save("event_date")} />
              <InlineField key={`a${o.attendees}`} label={t.sales.attendees} inputMode="numeric" value={o.attendees != null ? String(o.attendees) : ""} display={o.attendees} action={save("attendees")} />
              <InlineField key={`l${o.location}`} label="Luogo" placeholder="In sede" value={o.location ?? ""} display={o.location ?? "In sede"} action={save("location")} />
              <InlineField key={`h${hoursVal}`} label={t.detail.duration} inputMode="decimal" placeholder="2,5" value={hoursVal} display={hoursVal ? `${hoursVal} ${t.detail.hours}` : null} action={save("duration")} />
              <InlineField extra={<Link href={sourceHref(o.source)} className="text-xs underline hover:text-foreground">vedi tutti</Link>} key={`s${o.source}`} label={t.sales.sourceLabel} type="select" value={normalizeSource(o.source)} options={SOURCE_CHOICES} display={sourceLabel(o.source)} action={save("source")} />
              <InlineField key={`k${o.kind}`} label={t.sales.kind} type="select" value={o.kind} options={(Object.keys(t.sales.kinds) as OppKind[]).map((k) => ({ value: k, label: t.sales.kinds[k] }))} display={t.sales.kinds[o.kind as OppKind]} action={save("kind")} />
              <Row label={t.sales.created}>{formatDate(o.created_at)}</Row>
            </dl>
          </Card>
          <Card className="order-5 px-5 py-2">
            <dl>
              <InlineField key={`v${value}`} label={`${t.sales.value} (${t.money.included})`} inputMode="decimal" placeholder="0,00" value={value != null ? centsToField(value) : ""} display={value != null ? <span className="text-base tabular-nums">{formatEuro(value)}</span> : <span className="text-brand">Aggiungi</span>} action={save("expected_value")} />
              {value != null && <InlineField key={`i${vatC}`} label={t.money.ofWhich} inputMode="decimal" placeholder="0,00" value={centsToField(vatC)} display={formatEuro(vatC)} action={save("vat")} />}
              <InlineField key={`m${o.catering_mode}`} label="Catering" type="select" value={o.catering_mode} options={Object.entries(CATERING).map(([k, l]) => ({ value: k, label: l }))} display={CATERING[o.catering_mode as keyof typeof CATERING]} action={save("catering_mode")} />
              {o.catering_mode !== "none" && <InlineField key={`k${o.catering_cents}`} label={o.catering_mode === "separate" ? "Importo catering" : "di cui catering"} inputMode="decimal" placeholder="0,00" value={centsToField(o.catering_cents)} display={o.catering_cents != null ? formatEuro(o.catering_cents) : <span className="text-brand">Aggiungi</span>} action={save("catering")} />}
              {o.catering_mode === "separate" && total != null && <Row label="Totale con catering">{formatEuro(total)}</Row>}
              {finance && (
                <>
                  <Row label={t.sales.collected}>{formatEuro(collected)}</Row>
                  {total != null && total > 0 && <Row label={t.sales.outstanding}><span className={outstandingCents(total, collected) > 0 ? "text-brand" : "text-success"}>{formatEuro(outstandingCents(total, collected))}</span></Row>}
                  <Row label="Spese evento">{formatEuro(spent)}</Row>
                  <InlineField key={`f${o.marketing_fee}`} label={`Compenso marketing ${String(feeSettings.percent).replace(".", ",")}%`} type="select"
                    value={o.marketing_fee == null ? "" : o.marketing_fee ? "yes" : "no"}
                    options={[{ value: "", label: "Automatico" }, { value: "yes", label: "Sì" }, { value: "no", label: "No" }]}
                    display={<>{hasFee ? formatEuro(fee) : "Non dovuto"}{o.marketing_fee == null && <span className="font-normal text-muted"> (auto)</span>}</>} action={save("marketing_fee")} />
                  {(collected !== 0 || spent !== 0) && <Row label="Margine (incassato − spese − compenso)"><span className={collected - spent - fee < 0 ? "text-brand" : "text-success"}>{formatEuro(collected - spent - fee)}</span></Row>}
                </>
              )}
            </dl>
            {finance && (
              <>
                {expenses.length > 0 && (
                  <ul className="border-t border-border py-1">
                    {expenses.map((x) => (
                      <li key={x.id} className="flex items-center justify-between gap-2 py-1 text-xs">
                        <span className="min-w-0 truncate text-muted">{formatDate(x.spent_on)} · {x.expense_categories?.name ?? t.finance.noCategory}{x.supplier || x.description ? ` · ${x.supplier ?? x.description}` : ""}{x.payment_status === "unpaid" ? ` · ${t.finance.unpaid}` : ""}</span>
                        <span className="flex shrink-0 items-center gap-1 tabular-nums">{formatEuro(x.total_cents)}
                          <ActionMenu size="sm">
                            <EditExpenseButton def={x} categories={catRes} opportunityId={id} />
                            <ConfirmButton menu label={t.common.delete} title="Eliminare la spesa?" body="L'operazione non è reversibile." action={deleteExpense.bind(null, x.id)} />
                          </ActionMenu>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="flex flex-wrap gap-2 border-t border-border py-3">
                  <RecordPaymentButton preset={{ contact: contact ? { id: contact.id, name: contact.display_name } : null, opportunity_id: id }} />
                  <NewExpenseButton variant="secondary" opportunityId={id} categories={catRes} />
                </div>
              </>
            )}
          </Card>
          <section className="order-6 space-y-2">
            <h2 className="text-sm font-semibold">Preventivi e documenti</h2>
            <DocumentsPanel parent={{ opportunity_id: id }} docs={docs} signed={signed} canModerate={canModerate} />
          </section>
        </div>
      </div>
    </>
  );
}
