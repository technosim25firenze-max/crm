import Link from "@/components/nav-link";
import { createClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth";
import { Badge, Button, Card, EmptyState, Input, PageHeader, Select } from "@/components/ui";
import { CampaignComposer } from "@/components/campaign-composer";
import { setMarketingConsent } from "@/lib/actions/contacts";
import { AUDIENCES, personalize, selectAudience, type AudienceKey } from "@/lib/audience";
import { loadPeopleForMarketing } from "@/lib/audience-data";
import { emailConfigured } from "@/lib/email";
import { formatDate, formatDateTime, romeDayKey } from "@/lib/format";
import { ContactActions } from "@/components/contact-actions";
import { CopyButton } from "@/components/copy-button";

export const metadata = { title: "Marketing" };

type Search = { audience?: string; tag?: string; q?: string; reuse?: string };

/** Scegli a chi scrivere, poi cosa: email a chi ha dato il consenso, oppure copia messaggio e numero uno per uno. */
export default async function MarketingPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requirePermission("consents.record");
  const sp = await searchParams;
  const audience: AudienceKey = sp.audience && sp.audience in AUDIENCES ? (sp.audience as AudienceKey) : "all";
  const supabase = await createClient();
  const [people, { data: tags }, { data: campaigns }] = await Promise.all([
    loadPeopleForMarketing(supabase),
    supabase.from("tags").select("name").order("name"),
    supabase.from("email_campaigns").select("id,subject,body,audience,recipients,failed,created_at").order("created_at", { ascending: false }).limit(10),
  ]);
  const filters = { audience, tag: sp.tag || undefined, q: sp.q || undefined };
  const list = selectAudience(people, filters, romeDayKey(new Date()));
  const reachable = list.filter((p) => p.consent && p.email);
  const noConsent = list.filter((p) => !p.consent).length;
  const reuse = campaigns?.find((c) => c.id === sp.reuse);

  return (
    <>
      <PageHeader title="Marketing" subtitle="Offerte, auguri e proposte. Le email vanno solo a chi ha accettato di riceverle." />
      <form action="/marketing" className="mb-4 flex flex-wrap gap-2">
        <Select name="audience" defaultValue={audience} aria-label="Pubblico" className="w-64">{Object.entries(AUDIENCES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
        <Select name="tag" defaultValue={sp.tag ?? ""} aria-label="Tag" className="w-44"><option value="">Tutti i tag</option>{tags?.map((x) => <option key={x.name} value={x.name}>{x.name}</option>)}</Select>
        <Input name="q" defaultValue={sp.q ?? ""} placeholder="Nome o preferenza (es. GT3)" aria-label="Cerca" className="w-64" />
        <Button type="submit" variant="secondary">Filtra</Button>
      </form>
      <p className="mb-4 text-sm text-muted"><strong className="text-foreground">{list.length}</strong> clienti · <strong className="text-foreground">{reachable.length}</strong> raggiungibili via email{noConsent > 0 ? ` · ${noConsent} senza consenso` : ""}</p>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <CampaignComposer key={reuse?.id ?? "new"} filters={filters} canSend={emailConfigured()} initial={reuse} recipients={reachable.map((p) => ({ name: p.name, email: p.email!, phone: p.phone }))} />
        <Card className="overflow-hidden">
          <h2 className="border-b border-border px-4 py-3 text-sm font-semibold">Clienti nel filtro</h2>
          {list.length ? (
            <ul className="max-h-[36rem] divide-y divide-border overflow-auto">
              {list.slice(0, 200).map((p) => {
                return (
                  <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                    <div className="min-w-0">
                      <Link href={`/contacts/${p.id}`} className="font-medium hover:underline">{p.name}</Link>
                      <p className="truncate text-xs text-muted">{[p.email ?? "senza email", p.birthday ? `compleanno ${formatDate(p.birthday).slice(0, 5)}` : null, p.last_visit ? `ultima visita ${formatDate(p.last_visit)}` : null, p.preferences].filter(Boolean).join(" · ")}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {p.consent ? (
                        <>
                          <Badge tone="success">Accetta</Badge>
                          <CopyButton compact label="Copia il messaggio" text={personalize(audience === "birthdays" ? "Ciao {nome}, tanti auguri da TechnoSim25!" : "Ciao {nome}, ", p.first_name)}>Messaggio</CopyButton>
                          <ContactActions phone={p.phone} email={p.email} compact />
                        </>
                      ) : (
                        <form action={setMarketingConsent.bind(null, p.id, true)}><Button type="submit" size="sm" variant="ghost" title="Da usare solo se il cliente ha davvero accettato">Segna consenso</Button></form>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : <EmptyState title="Nessun cliente in questo filtro." />}
          {list.length > 200 && <p className="border-t border-border px-4 py-2 text-xs text-muted">Mostrati i primi 200: restringi con la ricerca.</p>}
        </Card>
      </div>

      {!!campaigns?.length && (
        <Card className="mt-6">
          <h2 className="border-b border-border px-4 py-3 text-sm font-semibold">Email inviate</h2>
          <ul className="divide-y divide-border">
            {campaigns.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <span className="min-w-0"><span className="block truncate font-medium">{c.subject}</span><span className="text-xs text-muted">{formatDateTime(c.created_at)} · {c.audience} · {c.recipients} inviate{c.failed ? `, ${c.failed} non riuscite` : ""}</span></span>
                <Link href={`/marketing?${new URLSearchParams({ audience, reuse: c.id })}`} className="shrink-0 text-[13px] font-medium underline">Riusa</Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
