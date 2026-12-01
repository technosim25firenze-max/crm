import { ClickRow } from "@/components/click-row";
import Link from "@/components/nav-link";
import { createClient } from "@/lib/supabase/server";
import { getProfile } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { ActionMenu } from "@/components/action-menu";
import { archiveContact } from "@/lib/actions/contacts";
import type { Contact } from "@/lib/types";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { ContactsTabs } from "@/components/contacts-tabs";
import { SearchBox } from "@/components/search-box";
import { Pager } from "@/components/pager";
import { ConfirmButton, EditContactButton, NewContactButton } from "@/components/forms";
import { ContactActions } from "@/components/contact-actions";
import { CollectDuesButton } from "@/components/collect-button";
import { loadContactDues } from "@/lib/contact-dues";
import { fetchAll, searchRows } from "@/lib/search";
import { formatDate, romeDayKey } from "@/lib/format";
import { relativeDay } from "@/lib/leads";
import { sourceHref, sourceLabel, storedSources, type Source } from "@/lib/sources";
import { X } from "lucide-react";
import { t } from "@/lib/i18n/it";

export const metadata = { title: t.contacts.title };
const PAGE_SIZE = 50;

export default async function ContactsPage({ searchParams }: { searchParams: Promise<{ q?: string; tag?: string; page?: string; source?: string }> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const q = sp.q?.trim() ?? "";
  const supabase = await createClient();
  const { role } = await getProfile();
  const canArchive = can(role, "contacts.archive"), canPay = can(role, "payments.record");
  const { data: tags } = await supabase.from("tags").select("id,name").order("name");
  const tag = tags?.find((x) => x.id === sp.tag);
  const source = sp.source && (t.sourceOptions as readonly string[]).includes(sp.source) ? (sp.source as Source) : null;

  const list = () => {
    let query = supabase
      .from("contacts")
      .select(`*,contact_tags(tags(id,name)),company_contacts(companies(id,name))${tag ? ",filter:contact_tags!inner(tag_id)" : ""}`, { count: "exact" })
      .is("archived_at", null)
      .order("created_at", { ascending: false })
      .order("id");
    if (tag) query = query.eq("filter.tag_id", tag.id);
    if (source) query = query.in("source", storedSources(source));
    return query;
  };
  type Row = Contact & { contact_tags: { tags: { id: string; name: string } | null }[]; company_contacts: { companies: { id: string; name: string } | null }[] };
  const from = (page - 1) * PAGE_SIZE;
  let data: Row[], count: number;
  if (q) {
    const found = searchRows(await fetchAll((a, b) => list().range(a, b).returns<Row[]>()), q, (c) => ({
      names: [c.display_name, ...c.company_contacts.map((x) => x.companies?.name)],
      other: [c.email], phones: [c.phone],
    }));
    data = found.slice(from, from + PAGE_SIZE);
    count = found.length;
  } else {
    const r = await list().range(from, from + PAGE_SIZE - 1).returns<Row[]>();
    data = r.data ?? []; count = r.count ?? 0;
  }
  const today = romeDayKey(new Date());
  // Solo chi registra incassi vede "Incassato" nel menu.
  const dues = canPay ? Map.groupBy(await loadContactDues(supabase, data.map((c) => c.id)), (d) => d.contact_id) : null;
  const pill = (on: boolean) => `rounded-full border px-3 py-1 ${on ? "border-foreground bg-foreground text-background" : "border-border text-muted hover:text-foreground"}`;
  const href = (tagId?: string, from: string | null = source) => `/contacts?${new URLSearchParams({ ...(q ? { q } : {}), ...(tagId ? { tag: tagId } : {}), ...(from ? { source: from } : {}) })}`;

  return (
    <>
      <PageHeader title={t.contacts.title} actions={<NewContactButton />} />
      <ContactsTabs active="people" />
      <SearchBox action="/contacts" q={sp.q} keep={source ? { source } : undefined} />
      {source && (
        <p className="mb-4 flex flex-wrap items-center gap-2 text-sm">
          <Link href={href(tag?.id, null)} className={`${pill(true)} inline-flex items-center gap-1.5`} aria-label="Togli il filtro origine">Origine: {t.sources[source]} <X size={13} aria-hidden="true" /></Link>
          <span className="text-muted">{count === 1 ? "1 contatto" : `${count} contatti`}</span>
        </p>
      )}
      {!!tags?.length && (
        <div className="mb-4 flex flex-wrap gap-1.5 text-[13px]">
          <Link href={href()} className={pill(!tag)}>{t.common.all}</Link>
          {tags.map((x) => <Link key={x.id} href={href(x.id)} className={pill(tag?.id === x.id)}>{x.name}</Link>)}
        </div>
      )}
      <Card>
        {data.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border text-[13px] text-muted">
                <tr>{["Cliente", "Contatta", "Origine", "Ultimo contatto"].map((h) => <th key={h} className="px-4 py-2.5 font-medium">{h}</th>)}<th className="w-12" /></tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.map((c) => {
                  const own = c.contact_tags.flatMap((x) => (x.tags ? [x.tags] : []));
                  const companies = c.company_contacts.flatMap((x) => (x.companies ? [x.companies] : []));
                  return (
                    <ClickRow key={c.id} href={`/contacts/${c.id}`}>
                      <td className="px-4 py-2.5">
                        <span className="flex flex-wrap items-center gap-1.5"><Link href={`/contacts/${c.id}`} className="font-medium hover:underline">{c.display_name}</Link>{own.map((g) => <Badge key={g.id} tone="brand">{g.name}</Badge>)}</span>
                        <div className="text-xs text-muted">
                          {companies.map((co, i) => <span key={co.id}>{i > 0 && ", "}<Link href={`/companies/${co.id}`} className="hover:underline">{co.name}</Link></span>)}
                          {companies.length > 0 && (c.phone || c.email) && " · "}{[c.phone, c.email].filter(Boolean).join(" · ")}
                        </div>
                      </td>
                      <td className="px-4 py-2.5"><ContactActions phone={c.phone} email={c.email} compact /></td>
                      <td className="px-4 py-2.5"><Link href={sourceHref(c.source)} title="Tutti i contatti di questa origine" className="text-muted hover:text-foreground hover:underline">{sourceLabel(c.source)}</Link></td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-muted" title={formatDate(c.last_contact_at)}>{relativeDay(romeDayKey(c.last_contact_at), today)}</td>
                      <td className="px-2 py-2 text-right">
                        <ActionMenu size="sm">
                          <CollectDuesButton contactId={c.id} dues={dues?.get(c.id) ?? []} />
                          <EditContactButton menu contact={c} />
                          {canArchive && <ConfirmButton menu label={t.common.archive} title={t.contacts.archiveTitle} body={t.contacts.archiveBody} action={archiveContact.bind(null, c.id)} />}
                        </ActionMenu>
                      </td>
                    </ClickRow>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <EmptyState title={t.contacts.empty} hint={q || tag || source ? undefined : t.contacts.emptyHint} />}
        <Pager base="/contacts" page={page} pageSize={PAGE_SIZE} total={count} params={{ q: sp.q, tag: sp.tag, source: source ?? undefined }} />
      </Card>
    </>
  );
}
