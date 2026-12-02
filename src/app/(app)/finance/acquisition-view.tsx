import { CalendarCheck, CircleDollarSign, Megaphone, TrendingUp } from "lucide-react";
import Link from "@/components/nav-link";
import { Badge, Card } from "@/components/ui";
import { Stat } from "@/components/stat";
import { TrendChart } from "@/components/charts";
import { MetaSpendButton } from "@/components/finance-forms";
import { Donut } from "@/components/donut";
import { Panel } from "@/components/panel";
import { cohortMoney, fromMetaAds, isAdSpend, isMetaSpend, metaCohort, originOf, slices, topSources } from "@/lib/acquisition";
import { sourceHref, sourceLabel, type Source } from "@/lib/sources";
import { lastMonths } from "@/lib/finance";
import type { loadLedger, LedgerPayment } from "@/lib/money-data";
import type { DateRange } from "@/lib/dates";
import { formatDate, formatEuro, monthName, romeDayKey, romeMonthKey } from "@/lib/format";

type Ledger = Awaited<ReturnType<typeof loadLedger>>;
const signed = (p: LedgerPayment) => (p.kind === "refund" ? -1 : 1) * p.amount_cents;
const sum = <T,>(rows: T[], value: (r: T) => number) => rows.reduce((a, r) => a + value(r), 0);

/** Origini dei clienti e rendimento della pubblicità Meta nel periodo scelto. */
export function AcquisitionView({ ledger, range, outstanding, canSpend }: { ledger: Ledger; range: DateRange; outstanding: { key: string; due: number }[]; canSpend: boolean }) {
  const contactOfDeal = (d: { contact_id: string | null }) => ledger.contacts.get(d.contact_id ?? "");
  const dealOf = (p: LedgerPayment) => ledger.byDeal.get(p.opportunity_id ?? "");
  const contactOf = (p: LedgerPayment) => ledger.contacts.get(p.contact_id ?? dealOf(p)?.contact_id ?? "");
  const inRange = (iso: string) => { const at = new Date(iso); return at >= range.from && at < range.to; };

  const manual = ledger.deals.filter((d) => !d.booking_id);
  const leads = manual.filter((d) => inRange(d.created_at));
  const pays = ledger.payments.filter((p) => inRange(p.paid_at));

  const sources = new Map<Source, { leads: number; won: number; collected: number }>();
  const row = (s: Source) => sources.get(s) ?? sources.set(s, { leads: 0, won: 0, collected: 0 }).get(s)!;
  leads.forEach((d) => { const r = row(originOf(d, contactOfDeal(d))); r.leads++; if (d.stageKind === "won") r.won++; });
  pays.forEach((p) => { row(originOf(dealOf(p), contactOf(p))).collected += signed(p); });
  const top = topSources([...manual.map((d) => originOf(d, contactOfDeal(d))), ...ledger.payments.map((p) => originOf(dealOf(p), contactOf(p)))]);
  const pie = (value: "leads" | "collected") => slices(new Map([...sources].map(([s, r]) => [s, r[value]])), top, sourceLabel, sourceHref);

  // Meta: la spesa è quella registrata; i ricavi sono gli incassi, nel periodo, di clienti arrivati dagli annunci.
  const spent = ledger.expenses.filter((e) => e.spent_on >= range.fromStr && e.spent_on <= range.toStr);
  const spend = sum(spent.filter(isMetaSpend), (e) => e.total_cents);
  const unlabelled = sum(spent.filter((e) => isAdSpend(e) && !isMetaSpend(e)), (e) => e.total_cents);
  const metaPays = ledger.payments.filter((p) => fromMetaAds(dealOf(p), contactOf(p)));
  const cohort = metaCohort(ledger.deals, (d) => fromMetaAds(d, contactOfDeal(d)), romeMonthKey);
  const metaLeads = cohort.leads.filter((d) => inRange(d.created_at));
  // Residuo con le stesse regole di "Da incassare" (le prenotazioni del sito contano anche quanto pagato online).
  const dueByKey = new Map(outstanding.map((x) => [x.key, x.due]));
  const due = (d: (typeof ledger.deals)[number]) => dueByKey.get(d.booking_id ? `b${d.booking_id}` : `o${d.id}`) ?? 0;
  const bookings = cohort.booked.filter((x) => inRange(x.leadAt)).sort((a, b) => b.leadAt.localeCompare(a.leadAt));
  const booked = bookings.length;
  const value = sum(bookings, (x) => x.deal.total ?? 0);
  const paidByDeal = new Map<string, number>();
  ledger.payments.forEach((p) => { if (p.opportunity_id) paidByDeal.set(p.opportunity_id, (paidByDeal.get(p.opportunity_id) ?? 0) + signed(p)); });
  const money = (list: typeof metaLeads, won: typeof bookings) => cohortMoney(list, won.map((x) => x.deal), (d) => paidByDeal.get(d.id) ?? 0, due);
  const period = money(metaLeads, bookings);
  const times = (v: number, s: number) => (s ? `${(v / s).toFixed(1).replace(".", ",")}×` : "—");

  const months = lastMonths(romeDayKey(new Date()), 12);
  const monthly = months.map((k) => {
    const won = cohort.booked.filter((x) => x.month === k);
    const list = cohort.leads.filter((d) => romeMonthKey(d.created_at) === k);
    return {
      k, label: monthName(k),
      spend: sum(ledger.expenses.filter((e) => isMetaSpend(e) && e.spent_on.startsWith(k)), (e) => e.total_cents),
      cash: sum(metaPays.filter((p) => romeMonthKey(p.paid_at) === k), signed),
      leads: list.length, booked: won.length, ...money(list, won),
    };
  });
  const history = monthly.filter((r) => r.spend || r.cash || r.leads || r.booked).reverse();

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h2 className="text-lg font-semibold tracking-[-0.01em]">Da dove arrivano i clienti</h2>
        <div className="grid gap-4 xl:grid-cols-2">
          <Panel title="Nuovi lead per origine" hint="Lead inseriti nel periodo"><Donut data={pie("leads")} caption="lead" /></Panel>
          <Panel title="Incassato per origine" hint="Incassi del periodo, IVA inclusa"><Donut data={pie("collected")} format={(v) => formatEuro(v)} caption="incassato" /></Panel>
        </div>
        {sources.size > 0 && (
          <Card className="overflow-x-auto">
            <table className="data-table">
              <thead><tr><th>Origine</th><th className="num">Nuovi lead</th><th className="num">Prenotati</th><th className="num">Conversione</th><th className="num">Incassato</th></tr></thead>
              <tbody>{[...sources].sort((a, b) => b[1].collected - a[1].collected || b[1].leads - a[1].leads).map(([s, r]) => (
                <tr key={s}>
                  <td><Link href={sourceHref(s)} className="font-medium hover:underline">{sourceLabel(s)}</Link></td>
                  <td className="num">{r.leads}</td><td className="num">{r.won}</td>
                  <td className="num text-muted">{r.leads ? `${Math.round(r.won / r.leads * 100)}%` : "—"}</td>
                  <td className="num font-medium">{formatEuro(r.collected)}</td>
                </tr>))}
              </tbody>
            </table>
          </Card>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="max-w-2xl">
            <h2 className="text-lg font-semibold tracking-[-0.01em]">Pubblicità Meta</h2>
            <p className="text-xs text-muted">Lead e clienti arrivati da Meta Ads, modulo Meta o referenze attribuite a Meta. Il social organico non è incluso.</p>
          </div>
          {canSpend && <MetaSpendButton />}
        </div>
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          <Stat label="Spesa Meta" value={spend} format="eur" icon={Megaphone} tone="warning" sub={`${metaLeads.length} lead nel periodo`} />
          <Stat label="Incassato dai lead" value={period.collected} format="eur" icon={CircleDollarSign} tone="success" sub="Dei lead del periodo, quando che sia" />
          <Stat label="Prenotato da incassare" value={period.open} format="eur" icon={CalendarCheck} tone="info" sub={`${booked} prenotazioni in tutto`} />
          <Stat label="Totale generato" value={period.total} format="eur" icon={TrendingUp} tone="violet" sub="Incassato + da incassare" />
        </div>
        <Card className="grid grid-cols-2 gap-px">
          {([["Ritorno su incassi", times(period.collected, spend), "Incassato dai lead ÷ spesa"],
            ["Ritorno totale", times(period.total, spend), "Incassato e prenotato ÷ spesa"]] as const).map(([label, v, hint]) => (
            <div key={label} className="px-5 py-4">
              <p className="text-sm text-muted">{label}</p>
              <p className="mt-1 text-3xl tracking-[-0.01em] tabular-nums">{v}</p>
              <p className="mt-1 text-xs text-muted">{hint}</p>
            </div>
          ))}
        </Card>
        {unlabelled > 0 && <p className="rounded-card border border-border bg-warning-soft px-4 py-3 text-sm"><strong>{formatEuro(unlabelled)}</strong> di spese «Pubblicità» nel periodo non sono contati come Meta. Se lo sono, scrivi «Meta» nel fornitore.</p>}

        <Panel title="Prenotazioni dai lead Meta" hint="Lead arrivati nel periodo che hanno prenotato, anche più avanti e anche se non hanno ancora pagato" aside={formatEuro(value)} className="overflow-hidden">
          {bookings.length ? (
            <div className="overflow-x-auto"><table className="data-table">
              <thead><tr><th>Cliente</th><th>Lead arrivato</th><th>Data evento</th><th className="num">Valore</th><th className="num">Incassato</th><th className="num">Da incassare</th></tr></thead>
              <tbody>{bookings.map(({ deal, leadAt }) => (
                <tr key={deal.id}>
                  <td><Link href={deal.booking_id ? `/bookings/${deal.booking_id}` : `/sales/${deal.id}`} className="font-medium hover:underline">{deal.title}</Link></td>
                  <td className="whitespace-nowrap text-muted">{formatDate(leadAt)}</td>
                  <td className="whitespace-nowrap text-muted">{deal.event_date ? formatDate(deal.event_date) : "—"}</td>
                  <td className="num font-medium">{deal.total == null ? "—" : formatEuro(deal.total)}</td>
                  <td className="num text-muted">{deal.total == null ? "—" : formatEuro(deal.total - due(deal))}</td>
                  <td className="num">{due(deal) ? <Badge tone="warning">{formatEuro(due(deal))}</Badge> : <span className="text-muted">—</span>}</td>
                </tr>))}
              </tbody>
            </table></div>
          ) : <p className="px-5 py-10 text-center text-sm text-muted">Nessuna prenotazione dai lead di questo periodo.</p>}
        </Panel>

        <Panel title="Ritorno mese per mese" hint="Per i lead creati in ogni mese: tutto ciò che hanno pagato o prenotato, anche nei mesi dopo, sulla spesa di quel mese. «Cassa del mese» è quanto entrato nel mese da qualsiasi lead Meta." className="overflow-hidden">
          <div className="p-5"><TrendChart data={[...history].reverse()} series={[{ key: "total", label: "Ritorno totale", color: "violet" }, { key: "collected", label: "Incassato", color: "success" }, { key: "spend", label: "Costo", color: "warning" }]} /></div>
          {history.length > 0 && (
            <div className="overflow-x-auto border-t border-border"><table className="data-table">
              <thead><tr><th>Mese</th><th className="num">Spesa</th><th className="num">Lead</th><th className="num">Incassato</th><th className="num">Da incassare</th><th className="num">Ritorno incassi</th><th className="num">Ritorno totale</th><th className="num">Cassa del mese</th></tr></thead>
              <tbody>{history.map((r) => (
                <tr key={r.k}><td className="whitespace-nowrap font-medium capitalize">{r.label}</td><td className="num">{formatEuro(r.spend)}</td><td className="num">{r.leads}</td><td className="num">{formatEuro(r.collected)}</td><td className="num text-muted">{formatEuro(r.open)}</td>
                  <td className="num font-semibold">{times(r.collected, r.spend)}</td><td className="num font-semibold">{times(r.total, r.spend)}</td><td className="num text-muted">{formatEuro(r.cash)}</td></tr>))}
              </tbody>
            </table></div>
          )}
        </Panel>
      </section>
    </div>
  );
}
