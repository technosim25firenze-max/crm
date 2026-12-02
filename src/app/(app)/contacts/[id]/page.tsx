import { CompanyPicker } from "@/components/company-picker";
import { ActionMenu } from "@/components/action-menu";
import Link from "@/components/nav-link";
import { notFound } from "next/navigation";
import { CalendarDays, Euro, Flag, X } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getProfile } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { Badge, Button, Card, Input, PageHeader } from "@/components/ui";
import { ConfirmButton, EditContactButton } from "@/components/forms";
import { Stat } from "@/components/stat";
import { ContactActions } from "@/components/contact-actions";
import { InlineField } from "@/components/inline-field";
import { DocumentsPanel } from "@/components/panels";
import { Thread } from "@/components/thread";
import { SubmitButton } from "@/components/submit-button";
import { NewBookingButton } from "@/components/booking-forms";
import { NewOpportunityButton } from "@/components/opportunity-form";
import { RecordPaymentButton } from "@/components/finance-forms";
import { loadBookingFormData } from "@/lib/booking-data";
import { buildThread } from "@/lib/thread";
import { addContactTag, archiveContact, mergeContacts, removeContactTag, setMarketingConsent, updateContactField, type ContactField } from "@/lib/actions/contacts";
import { linkContactCompany, unlinkContactCompany } from "@/lib/actions/companies";
import { findDuplicates } from "@/lib/actions/shared";
import { loadPeople, signDocuments } from "@/lib/people";
import { dealTitle, formatDate, formatDateTime, formatEuro } from "@/lib/format";
import { dealTotal, feeApplies } from "@/lib/marketing-fee";
import { normalizeSource, SOURCE_CHOICES, sourceHref, sourceLabel } from "@/lib/sources";
import { t } from "@/lib/i18n/it";
import type { Activity, Contact, Doc, Note } from "@/lib/types";

/** Scheda cliente: contatti in alto, lead e sessioni, cronologia; a destra dati, offerte e documenti. */
export default async function ContactPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const profile = await getProfile();
  const finance = can(profile.role, "payments.record");

  const { data: contact } = await supabase.from("contacts").select("*").eq("id", id).maybeSingle();
  if (!contact) notFound();
  const c = contact as Contact;
  const canModerate = can(profile.role, "contacts.archive");
  const from = `/contacts/${id}`;
  const none = Promise.resolve({ data: [] });

  const [tagsRes, linksRes, people, dups, companies, allTags, oppsRes, bookingsRes, bookingForm, notesRes, actsRes, paysRes, docsRes, consentRes] = await Promise.all([
    supabase.from("contact_tags").select("tags(id,name)").eq("contact_id", id),
    supabase.from("company_contacts").select("companies(id,name)").eq("contact_id", id),
    loadPeople(supabase),
    c.archived_at ? Promise.resolve([]) : findDuplicates(supabase, c.email, c.phone, id),
    supabase.from("companies").select("id,name").is("archived_at", null).order("name").limit(500),
    supabase.from("tags").select("name").order("name").limit(200),
    supabase.from("opportunities").select("id,name,event_date,expected_value_cents,agreed_value_cents,catering_mode,catering_cents,companies(name),pipeline_stages(name,kind)").eq("contact_id", id).is("booking_id", null).order("created_at", { ascending: false }),
    supabase.from("bookings").select("id,starts_at,service_name,resource_name,status,payment_status,total_cents").eq("contact_id", id).eq("is_test", false).order("starts_at", { ascending: false }).limit(100),
    loadBookingFormData(supabase),
    supabase.from("notes").select("id,body,author_id,created_at").eq("contact_id", id).order("created_at", { ascending: false }),
    supabase.from("activities").select("id,type,summary,created_at,actor_id").eq("contact_id", id).order("created_at", { ascending: false }).limit(100),
    finance ? supabase.from("payments").select("id,kind,amount_cents,vat_rate,method,paid_at,reference,source").eq("contact_id", id).order("paid_at", { ascending: false }).limit(500) : none,
    supabase.from("documents").select("id,title,category,url,storage_path,created_at").eq("contact_id", id).order("created_at", { ascending: false }),
    supabase.from("marketing_consents").select("status,recorded_at").eq("contact_id", id).eq("channel", "email").order("recorded_at", { ascending: false }).limit(1),
  ]);
  const tags = (tagsRes.data ?? []).flatMap((x) => (x.tags ? [x.tags as unknown as { id: string; name: string }] : []));
  const links = (linksRes.data ?? []).flatMap((x) => (x.companies ? [x.companies as unknown as { id: string; name: string }] : []));
  const pays = (paysRes.data ?? []) as { id: string; kind: string; amount_cents: number; vat_rate: number; method: string; paid_at: string; reference: string | null; source: string }[];
  const thread = buildThread({ notes: (notesRes.data ?? []) as Note[], payments: pays, activities: (actsRes.data ?? []) as Activity[] });
  const docs = (docsRes.data ?? []) as Doc[];
  const signed = await signDocuments(supabase, docs);
  const consent = consentRes.data?.[0];
  const accepts = consent?.status === "granted" && !c.do_not_contact;
  const preset = { id, name: c.display_name ?? t.contacts.noName };
  const collected = pays.reduce((a, p) => a + (p.kind === "refund" ? -1 : 1) * p.amount_cents, 0);
  const bookings = bookingsRes.data ?? [];
  const visits = bookings.filter((b) => !["cancelled", "no_show"].includes(b.status) && new Date(b.starts_at) <= new Date());
  const save = (field: ContactField) => updateContactField.bind(null, id, field, from);
  const empty = (text: string) => <p className="px-5 py-5 text-center text-sm text-muted">{text}</p>;

  return (
    <>
      <PageHeader back={{ href: "/contacts", label: t.contacts.title }} title={preset.name}
        actions={<>
          <NewOpportunityButton companies={companies.data ?? []} preset={preset} variant="secondary" />
          {can(profile.role, "bookings.manage") && <NewBookingButton {...bookingForm} canPay={finance} preset={preset} variant="secondary" />}
          {finance && <RecordPaymentButton preset={{ contact: preset }} />}
          <ActionMenu>
            <EditContactButton menu contact={c} />
            {canModerate && !c.archived_at && <ConfirmButton menu label={t.common.archive} title={t.contacts.archiveTitle} body={t.contacts.archiveBody} action={archiveContact.bind(null, id)} />}
          </ActionMenu>
        </>} />
      <div className="-mt-5 mb-6 flex flex-wrap items-center gap-3 text-sm text-muted">
        <ContactActions phone={c.phone} email={c.email} />
        {links.map((l) => <Link key={l.id} className="underline" href={`/companies/${l.id}`}>{l.name}</Link>)}
        {c.archived_at && <Badge tone="warning">{t.contacts.archived}</Badge>}
        {c.do_not_contact && <Badge tone="brand">{t.consents.doNotContact}</Badge>}
        {c.merged_into && <Link className="underline" href={`/contacts/${c.merged_into}`}>{t.contacts.mergedNotice}</Link>}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {dups.length > 0 && (
            <Card className="border-warning/30 bg-warning-soft p-4">
              <p className="text-sm font-medium">{t.contacts.duplicateTitle}</p>
              <ul className="mt-2 space-y-2">
                {dups.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-3 text-sm">
                    <span><Link className="font-medium underline" href={`/contacts/${d.id}`}>{d.display_name}</Link><span className="text-muted"> {[d.email, d.phone].filter(Boolean).join(" · ")}</span></span>
                    {can(profile.role, "contacts.merge") && <ConfirmButton size="sm" variant="secondary" label={t.contacts.merge} title={t.contacts.mergeTitle} body={`${t.contacts.mergeBody} (${d.display_name})`} action={mergeContacts.bind(null, id, d.id)} />}
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {finance && <Stat label="Totale incassato" value={collected} format="eur" icon={Euro} tone="success" />}
            <Stat label="Visite" value={visits.length} icon={Flag} tone="info" sub={visits[0] ? `Ultima: ${formatDate(visits[0].starts_at)}` : undefined} />
            <Stat label="Eventi" value={oppsRes.data?.length ?? 0} icon={CalendarDays} tone="violet" />
          </div>
          {!!oppsRes.data?.length && (
            <Card>
              <h2 className="border-b border-border px-5 py-3 text-sm font-semibold">Lead ed eventi</h2>
              <ul className="divide-y divide-border">{oppsRes.data.map((o) => {
                const st = o.pipeline_stages as unknown as { name: string; kind: string };
                const co = o.companies as unknown as { name: string } | null;
                const v = dealTotal({ value_cents: o.agreed_value_cents ?? o.expected_value_cents, catering_mode: o.catering_mode, catering_cents: o.catering_cents });
                return <li key={o.id}><Link href={`/sales/${o.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-hover">
                  <span><span className="font-medium">{dealTitle(co?.name, c.display_name, o.name)}</span>{o.event_date && <span className="block text-xs text-muted">{formatDate(o.event_date)}</span>}</span>
                  <span className="flex items-center gap-3"><Badge tone={st.kind === "won" ? "success" : st.kind === "lost" ? "brand" : "neutral"}>{st.name}</Badge>{v != null && <span className="tabular-nums">{formatEuro(v)}</span>}</span></Link></li>;
              })}</ul>
            </Card>
          )}
          <Card>
            <h2 className="border-b border-border px-5 py-3 text-sm font-semibold">Sessioni</h2>
            {bookings.length ? <ul className="max-h-80 divide-y divide-border overflow-auto">{bookings.map((b) => (
              <li key={b.id}><Link href={`/bookings/${b.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-hover">
                <span>{formatDateTime(b.starts_at)}<span className="block text-xs text-muted">{[b.service_name, b.resource_name].filter(Boolean).join(" · ")}</span></span>
                <span className="flex items-center gap-2">{b.status !== "confirmed" && <Badge>{t.bookingStatus[b.status as keyof typeof t.bookingStatus]}</Badge>}<Badge tone={b.payment_status === "paid" ? "success" : "warning"}>{t.paymentStatus[b.payment_status as keyof typeof t.paymentStatus]}</Badge>{b.total_cents != null && <span className="tabular-nums">{formatEuro(b.total_cents)}</span>}</span>
              </Link></li>))}</ul> : empty(t.contacts.noBookings)}
          </Card>
          <Thread parent={{ contact_id: id }} items={thread} people={people} userId={profile.id} canModerate={canModerate} />
        </div>

        <div className="space-y-4">
          <Card className="px-5 py-2">
            <dl>
              <InlineField key={`p${c.phone}`} label={t.contacts.phone} type="tel" value={c.phone ?? ""} display={c.phone} action={save("phone")} />
              <InlineField key={`e${c.email}`} label={t.contacts.email} type="email" value={c.email ?? ""} display={c.email && <span className="break-all">{c.email}</span>} action={save("email")} />
              <div className="flex justify-between gap-4 border-b border-border py-2 text-sm"><dt className="text-muted">Creato il</dt><dd className="font-medium tabular-nums">{formatDate(c.created_at)}</dd></div>
              <div className="flex justify-between gap-4 border-b border-border py-2 text-sm"><dt className="text-muted">Ultimo contatto</dt><dd className="font-medium tabular-nums">{formatDate(c.last_contact_at)}</dd></div>
              <InlineField key={`b${c.birthday}`} label="Compleanno" type="date" value={c.birthday ?? ""} display={c.birthday ? formatDate(c.birthday) : null} action={save("birthday")} />
              <InlineField key={`x${c.sim_preferences}`} label="Preferenze" placeholder="Auto, piste, giorni…" value={c.sim_preferences ?? ""} display={c.sim_preferences} action={save("sim_preferences")} />
              <InlineField extra={<Link href={sourceHref(c.source)} className="text-xs underline hover:text-foreground">vedi tutti</Link>} key={`s${c.source}`} label={t.contacts.source} type="select" value={normalizeSource(c.source)} options={SOURCE_CHOICES} display={sourceLabel(c.source)} action={save("source")} />
              {finance && (
                <InlineField key={`f${c.marketing_fee}`} label="Compenso marketing" type="select" value={c.marketing_fee == null ? "" : c.marketing_fee ? "yes" : "no"}
                  options={[{ value: "", label: "Automatico" }, { value: "yes", label: "Sì" }, { value: "no", label: "No" }]}
                  display={c.marketing_fee == null ? `Automatico: ${feeApplies(null, c) ? "sì" : "no"}` : c.marketing_fee ? "Sì" : "No"} action={save("marketing_fee")} />
              )}
            </dl>
          </Card>
          <Card className="space-y-3 p-4">
            <div className="flex items-center justify-between gap-3">
              <div><p className="text-sm font-semibold">Offerte e auguri</p>
                <p className="text-xs text-muted">{accepts ? `Accetta (dal ${formatDate(consent!.recorded_at)})` : consent ? "Non vuole riceverli" : "Consenso non ancora chiesto"}</p></div>
              {can(profile.role, "consents.record") && !c.do_not_contact && (
                <form action={setMarketingConsent.bind(null, id, !accepts)}><Button type="submit" size="sm" variant="secondary">{accepts ? "Disattiva" : "Ha accettato"}</Button></form>
              )}
            </div>
            <div className="border-t border-border pt-3">
              <div className="mb-2 flex flex-wrap gap-1.5">
                {tags.map((g) => (
                  <form key={g.id} action={removeContactTag.bind(null, id, g.id)}><Badge tone="brand" className="gap-1">{g.name}<button aria-label={t.common.remove}><X size={12} /></button></Badge></form>
                ))}
              </div>
              <form action={addContactTag.bind(null, id)} className="flex gap-2">
                <Input name="name" list="tag-list" placeholder={t.contacts.addTag} aria-label={t.contacts.addTag} maxLength={40} />
                <datalist id="tag-list">{allTags.data?.map((g) => <option key={g.name} value={g.name} />)}</datalist>
                <SubmitButton variant="secondary">{t.common.add}</SubmitButton>
              </form>
            </div>
          </Card>
          <Card className="p-4">
            <h2 className="mb-3 text-sm font-semibold">{t.contacts.company}</h2>
            {links.length > 0 && (
              <ul className="mb-3 space-y-2">
                {links.map((l) => (
                  <li key={l.id} className="flex items-center justify-between text-sm">
                    <Link className="font-medium hover:underline" href={`/companies/${l.id}`}>{l.name}</Link>
                    <form action={unlinkContactCompany.bind(null, from, id, l.id)}><button aria-label={t.common.remove} className="rounded-control p-1 text-muted hover:text-brand"><X size={14} /></button></form>
                  </li>
                ))}
              </ul>
            )}
            <form action={linkContactCompany.bind(null, from)} className="space-y-2">
              <input type="hidden" name="contact_id" value={id} />
              <CompanyPicker />
              <SubmitButton variant="secondary" size="sm">{t.contacts.linkCompany}</SubmitButton>
            </form>
          </Card>
          <section className="space-y-2">
            <h2 className="text-sm font-semibold">{t.contacts.tabs.documents}</h2>
            <DocumentsPanel parent={{ contact_id: id }} docs={docs} signed={signed} canModerate={canModerate} />
          </section>
        </div>
      </div>
    </>
  );
}
