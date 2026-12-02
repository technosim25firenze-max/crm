import Link from "@/components/nav-link";
import { notFound } from "next/navigation";
import { X } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getProfile } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { Badge, Card, PageHeader } from "@/components/ui";
import { ContactPicker } from "@/components/contact-picker";
import { ConfirmButton, EditCompanyButton } from "@/components/forms";
import { ActionMenu } from "@/components/action-menu";
import { DocumentsPanel, NotesPanel } from "@/components/panels";
import { SubmitButton } from "@/components/submit-button";
import { ContactActions } from "@/components/contact-actions";
import { NewOpportunityButton } from "@/components/opportunity-form";
import { InlineField } from "@/components/inline-field";
import { archiveCompany, renameCompany, linkContactCompany, unlinkContactCompany } from "@/lib/actions/companies";
import { loadPeople, signDocuments } from "@/lib/people";
import { dealTitle, formatDate, formatEuro } from "@/lib/format";
import { dealTotal } from "@/lib/marketing-fee";
import { t } from "@/lib/i18n/it";
import type { Company, Doc, Note } from "@/lib/types";

/** Azienda in un'unica pagina: referenti da contattare, lead, note e documenti. */
export default async function CompanyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const profile = await getProfile();
  const { data } = await supabase.from("companies").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const co = data as Company;
  const from = `/companies/${id}`;
  const canModerate = can(profile.role, "contacts.archive");
  const [people, linked, leads, notes, docsRes] = await Promise.all([
    loadPeople(supabase),
    supabase.from("company_contacts").select("contacts(id,display_name,email,phone,archived_at)").eq("company_id", id),
    supabase.from("opportunities").select("id,name,event_date,expected_value_cents,agreed_value_cents,catering_mode,catering_cents,contacts(display_name),pipeline_stages(name,kind)").eq("company_id", id).order("created_at", { ascending: false }),
    supabase.from("notes").select("id,body,author_id,created_at").eq("company_id", id).order("created_at", { ascending: false }),
    supabase.from("documents").select("id,title,category,url,storage_path,created_at").eq("company_id", id).order("created_at", { ascending: false }),
  ]);
  type Member = { id: string; display_name: string; email: string | null; phone: string | null; archived_at: string | null };
  const members = (linked.data ?? []).map((x) => x.contacts as unknown as Member | null).filter((m): m is Member => !!m && !m.archived_at);
  const docs = (docsRes.data ?? []) as Doc[];
  const info = [co.vat_number && `P. IVA ${co.vat_number}`, co.industry, [co.address, co.city].filter(Boolean).join(", ")].filter(Boolean).join(" · ");

  return (
    <>
      <PageHeader back={{ href: "/companies", label: t.contacts.companies }} title={co.name} subtitle={info || undefined}
        actions={<>
          <NewOpportunityButton companies={[{ id, name: co.name }]} variant="secondary" />
          <EditCompanyButton company={co} />
          {canModerate && <ActionMenu><ConfirmButton menu label={t.common.archive} title={t.company.archiveTitle} body={t.company.archiveBody} action={archiveCompany.bind(null, id)} /></ActionMenu>}
        </>} />
      <div className="-mt-5 mb-6 flex flex-wrap items-center gap-3 text-sm text-muted">
        <ContactActions phone={co.phone} email={co.email} />
        {co.website && <a className="underline" href={co.website} target="_blank" rel="noopener noreferrer">{co.website}</a>}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <h2 className="border-b border-border px-5 py-3 text-sm font-semibold">{t.company.contacts}</h2>
            {members.length ? (
              <ul className="divide-y divide-border">
                {members.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                    <span className="min-w-0"><Link className="font-medium hover:underline" href={`/contacts/${m.id}`}>{m.display_name}</Link><span className="block truncate text-xs text-muted">{[m.phone, m.email].filter(Boolean).join(" · ")}</span></span>
                    <span className="flex items-center gap-1.5"><ContactActions phone={m.phone} email={m.email} compact />
                      <form action={unlinkContactCompany.bind(null, from, m.id, id)}><button aria-label={t.common.remove} className="rounded-control p-1 text-muted hover:text-brand"><X size={14} /></button></form></span>
                  </li>
                ))}
              </ul>
            ) : <p className="px-5 py-4 text-sm text-muted">{t.company.noContacts}</p>}
            <form action={linkContactCompany.bind(null, from)} className="flex flex-wrap items-start gap-2 border-t border-border px-5 py-3">
              <input type="hidden" name="company_id" value={id} />
              <div className="min-w-0 flex-1 basis-56"><ContactPicker allowCreate /></div>
              <SubmitButton variant="secondary">{t.company.linkContact}</SubmitButton>
            </form>
          </Card>
          {!!leads.data?.length && (
            <Card>
              <h2 className="border-b border-border px-5 py-3 text-sm font-semibold">Lead ed eventi</h2>
              <ul className="divide-y divide-border">{leads.data.map((o) => {
                const st = o.pipeline_stages as unknown as { name: string; kind: string };
                const v = dealTotal({ value_cents: o.agreed_value_cents ?? o.expected_value_cents, catering_mode: o.catering_mode, catering_cents: o.catering_cents });
                return <li key={o.id}><Link href={`/sales/${o.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-hover">
                  <span><span className="font-medium">{dealTitle(co.name, (o.contacts as unknown as { display_name: string } | null)?.display_name, o.name)}</span>{o.event_date && <span className="block text-xs text-muted">{formatDate(o.event_date)}</span>}</span>
                  <span className="flex items-center gap-3"><Badge tone={st.kind === "won" ? "success" : st.kind === "lost" ? "brand" : "neutral"}>{st.name}</Badge>{v != null && <span className="tabular-nums">{formatEuro(v)}</span>}</span></Link></li>;
              })}</ul>
            </Card>
          )}
          <NotesPanel parent={{ company_id: id }} notes={(notes.data ?? []) as Note[]} people={people} userId={profile.id} canModerate={canModerate} />
        </div>
        <div className="space-y-4">
        <Card className="px-5 py-2">
          <dl><InlineField key={co.name} label="Nome azienda" value={co.name} display={co.name} action={renameCompany.bind(null, id)} /></dl>
        </Card>
        <section className="space-y-2">
          <h2 className="text-sm font-semibold">{t.contacts.tabs.documents}</h2>
          <DocumentsPanel parent={{ company_id: id }} docs={docs} signed={await signDocuments(supabase, docs)} canModerate={canModerate} />
        </section>
        </div>
      </div>
    </>
  );
}
