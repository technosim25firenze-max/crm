import Link from "@/components/nav-link";
import { createClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { Euro, Megaphone, Receipt, TrendingUp } from "lucide-react";
import { Badge, Card, EmptyState, PageHeader, Tabs } from "@/components/ui";
import { Stat } from "@/components/stat";
import { RangeBar } from "@/components/range-bar";
import { TrendChart } from "@/components/charts";
import { ActionMenu, menuItemClass } from "@/components/action-menu";
import { ConfirmButton } from "@/components/forms";
import { LinkContactButton } from "@/components/booking-forms";
import { EditExpenseButton, NewExpenseButton, RecordPaymentButton, RefundButton, PaymentButtons } from "@/components/finance-forms";
import { deleteExpense, setExpensePaid } from "@/lib/actions/finance";
import { previousRange, resolveRange } from "@/lib/dates";
import { growthPercent, lastMonths, periodResult } from "@/lib/finance";
import { loadLedger, loadOutstanding, type LedgerExpense, type LedgerPayment } from "@/lib/money-data";
import { loadFeeSettings } from "@/lib/settings";
import { loadEventOptions, loadExpenseCategories } from "@/lib/options";
import { BarList, Panel } from "@/components/panel";
import { OriginSelect } from "@/components/origin-select";
import { fromMetaAds, originOf } from "@/lib/acquisition";
import { SOURCE_CHOICES } from "@/lib/sources";
import { AcquisitionView } from "./acquisition-view";
import { formatDate, formatDateTime, formatEuro, monthName, romeDayKey, romeMonthKey } from "@/lib/format";
import { t } from "@/lib/i18n/it";

export const metadata = { title: t.finance.title };

type Search = { tab?: string; range?: string; from?: string; to?: string; origin?: string };
const pct = (n: number) => String(n).replace(".", ",");

const sumBy = <T,>(rows: T[], key: (r: T) => string, value: (r: T) => number): [string, number][] =>
  [...Map.groupBy(rows, key)].map(([k, list]) => [k, list.reduce((a, r) => a + value(r), 0)]);
const signed = (p: LedgerPayment) => (p.kind === "refund" ? -1 : 1) * p.amount_cents;

/** Soldi in un posto: risultato del periodo, incassi, spese e andamento nel tempo. Importi IVA inclusa. */
export default async function FinancePage({ searchParams }: { searchParams: Promise<Search> }) {
  const me = await requirePermission("finance.view");
  const sp = await searchParams;
  const tab = sp.tab === "payments" || sp.tab === "expenses" || sp.tab === "sources" ? sp.tab : "summary";
  const range = resolveRange(sp);
  const supabase = await createClient();
  const settings = await loadFeeSettings(supabase);
  const [ledger, categories, events] = await Promise.all([loadLedger(supabase, settings), loadExpenseCategories(supabase), loadEventOptions(supabase)]);

  // Filtro per origine (Riepilogo e Incassi): "meta" raccoglie tutto ciò che viene dalla pubblicità Meta.
  const origin = (tab === "summary" || tab === "payments") && (sp.origin === "meta" || SOURCE_CHOICES.some((s) => s.value === sp.origin)) ? sp.origin! : "";
  const matches = (dealId: string | null | undefined, contactId: string | null | undefined) => {
    const deal = ledger.byDeal.get(dealId ?? ""), contact = ledger.contacts.get(contactId ?? deal?.contact_id ?? "");
    return !origin || (origin === "meta" ? fromMetaAds(deal, contact) : originOf(deal, contact) === origin);
  };
  const payments = ledger.payments.filter((p) => matches(p.opportunity_id, p.contact_id));
  const loadDue = async () => {
    const all = await loadOutstanding(supabase, ledger.deals, ledger.payments);
    const dealOfBooking = new Map(ledger.deals.filter((d) => d.booking_id).map((d) => [`b${d.booking_id}`, d.id]));
    return all.filter((x) => matches(x.key.startsWith("o") ? x.key.slice(1) : dealOfBooking.get(x.key), null));
  };
  const keep = { ...(origin ? { origin } : {}) };
  const inPayments = (from: Date, to: Date) => payments.filter((p) => { const at = new Date(p.paid_at); return at >= from && at < to; });
  const inExpenses = (from: string, to: string) => ledger.expenses.filter((e) => e.spent_on >= from && e.spent_on <= to);
  const pays = inPayments(range.from, range.to), exps = inExpenses(range.fromStr, range.toStr);
  const now = periodResult(pays, exps);
  const tabs = (["summary", "sources", "payments", "expenses"] as const).map((k) => ({ href: `/finance?${new URLSearchParams({ tab: k, range: range.key, ...keep, ...(range.key === "custom" ? { from: range.fromStr, to: range.toStr } : {}) })}`, label: t.finance.tabs[k], active: tab === k }));
  const dealLabel = (id: string | null) => (id ? ledger.byDeal.get(id)?.title : undefined);

  let body: React.ReactNode;
  if (tab === "summary") {
    const prev = previousRange(range);
    const before = periodResult(inPayments(prev.from, prev.to), inExpenses(romeDayKey(prev.from), romeDayKey(new Date(prev.to.getTime() - 1))));
    const growth = growthPercent(now.collected, before.collected);
    const outstanding = await loadDue();
    const totalDue = outstanding.reduce((a, x) => a + x.due, 0);

    // Andamento: ultimi 12 mesi, indipendente dal periodo scelto.
    const months = lastMonths(romeDayKey(new Date()), 12);
    const payMonths = Map.groupBy(payments, (p) => romeMonthKey(p.paid_at)), expMonths = Map.groupBy(ledger.expenses, (e) => e.spent_on.slice(0, 7));
    const history = months.map((k) => ({ k, ...periodResult(payMonths.get(k) ?? [], expMonths.get(k) ?? []) })).filter((r) => r.collected || (!origin && (r.expenses || r.feePaid)));
    const trendMonths = months.map((k) => periodResult(payMonths.get(k) ?? [], expMonths.get(k) ?? []));

    body = (
      <div className="space-y-6">
        {origin && <p className="text-xs text-muted">Con un&apos;origine selezionata vedi solo incassi, compenso e importi da incassare: le spese non sono legate a un&apos;origine.</p>}
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          <Stat label="Incassato" value={now.collected} format="eur" icon={Euro} tone="success" delta={growth} deltaLabel={t.ranges.vsPrev} sub={`di cui IVA ${formatEuro(now.vat)}`} trend={trendMonths.map((r) => r.collected)} />
          {!origin && <Stat label="Spese" value={now.expenses} format="eur" icon={Receipt} tone="warning" delta={growthPercent(now.expenses, before.expenses)} deltaLabel={t.ranges.vsPrev} goodWhenDown sub={now.stripeFees ? `di cui commissioni Stripe ${formatEuro(now.stripeFees)}` : undefined} trend={trendMonths.map((r) => r.expenses)} />}
          <Stat label={`Compenso marketing ${pct(settings.percent)}%`} value={now.feeDue} format="eur" icon={Megaphone} tone="info" sub={`${origin ? "" : `Pagato ${formatEuro(now.feePaid)} · `}su incassato IVA ${settings.on === "gross" ? "inclusa" : "esclusa"}`} trend={trendMonths.map((r) => r.feeDue)} />
          {origin && <Stat label="Incassi" value={pays.filter((x) => x.kind === "payment").length} icon={Receipt} tone="violet" sub="Numero nel periodo" />}
          {origin && <Stat label="Da incassare" value={totalDue} format="eur" icon={TrendingUp} tone="warning" sub="Di questa origine, ad oggi" />}
          {!origin && <Stat label="Risultato" value={now.result} format="eur" icon={TrendingUp} tone={now.result < 0 ? "brand" : "violet"} delta={growthPercent(now.result, before.result)} deltaLabel={t.ranges.vsPrev} sub="Prima delle imposte, IVA inclusa" trend={trendMonths.map((r) => r.result)} />}
        </div>
        {(() => {
          const due = ledger.payments.reduce((a, p) => a + p.fee_cents, 0) - ledger.expenses.reduce((a, e) => a + (e.isFee ? e.total_cents : 0), 0);
          return !origin && due > 0 ? <p className="rounded-card border border-border bg-warning-soft px-4 py-3 text-sm">Compenso marketing ancora da pagare in totale: <strong>{formatEuro(due)}</strong>. Quando lo paghi, registralo come spesa nella categoria «Compenso marketing».</p> : null;
        })()}
        {history.length > 0 && (
          <Panel title="Andamento mensile" hint="Ultimi 12 mesi, indipendente dal periodo scelto" className="overflow-hidden">
            <div className="p-5"><TrendChart data={history.map((r) => ({ label: monthName(r.k), collected: r.collected, costs: r.expenses + r.feeDue, result: r.result }))}
              series={origin ? [{ key: "collected", label: "Incassato", color: "success" }] : [{ key: "collected", label: "Incassato", color: "success" }, { key: "costs", label: "Spese e compenso", color: "warning" }, { key: "result", label: "Risultato", color: "violet" }]} /></div>
            <div className="overflow-x-auto border-t border-border">
              <table className="data-table">
                <thead><tr><th>Mese</th><th className="num">Incassato</th>{!origin && <th className="num">Spese</th>}<th className="num">Compenso</th>{!origin && <th className="num">Risultato</th>}</tr></thead>
                <tbody>{[...history].reverse().map((r) => (
                  <tr key={r.k}><td className="font-medium capitalize">{monthName(r.k)}</td><td className="num">{formatEuro(r.collected)}</td>{!origin && <td className="num text-muted">{formatEuro(r.expenses)}</td>}<td className="num text-muted">{formatEuro(r.feeDue)}</td>
                    {!origin && <td className="num"><Badge tone={r.result < 0 ? "brand" : "success"}>{formatEuro(r.result)}</Badge></td>}</tr>))}
                </tbody>
              </table>
            </div>
          </Panel>
        )}
        <div className="grid gap-4 lg:grid-cols-2">
          {!origin && <Panel title="Spese per categoria" hint="Nel periodo"><BarList rows={[...sumBy(exps, (e) => e.category, (e) => e.total_cents), ...(now.stripeFees ? [["Commissioni Stripe", now.stripeFees] as [string, number]] : [])]} /></Panel>}
          <Panel title={t.finance.byMethod} hint="Incassi del periodo"><BarList rows={sumBy(pays, (p) => t.finance.methods[p.method as keyof typeof t.finance.methods] ?? p.method, signed)} /></Panel>
        </div>
        <Panel title={t.finance.outstanding} hint="Eventi prenotati e sessioni non saldati" aside={formatEuro(totalDue)} className="overflow-hidden">
          {outstanding.length ? (
            <div className="overflow-x-auto"><table className="data-table">
              <thead><tr><th>Cliente</th><th>Data</th><th className="num">Residuo</th></tr></thead>
              <tbody>{outstanding.map((x) => (
                <tr key={x.key}><td><Link href={x.href} className="font-medium hover:underline">{x.label}</Link></td><td className="whitespace-nowrap text-muted">{x.date ? formatDate(x.date) : "—"}</td><td className="num font-medium">{formatEuro(x.due)}</td></tr>))}
              </tbody>
            </table></div>
          ) : <EmptyState title={t.finance.nothingOutstanding} />}
        </Panel>
      </div>
    );
  } else if (tab === "sources") {
    body = <AcquisitionView ledger={ledger} range={range} outstanding={await loadOutstanding(supabase, ledger.deals, ledger.payments)} canSpend={can(me.role, "payments.record")} />;
  } else if (tab === "payments") {
    const refunded = new Map<string, number>();
    ledger.payments.filter((p) => p.kind === "refund" && p.refund_of).forEach((p) => refunded.set(p.refund_of!, (refunded.get(p.refund_of!) ?? 0) + p.amount_cents));
    body = (
      <Card className="overflow-x-auto">
        {pays.length ? (
          <table className="data-table">
            <thead><tr>{[t.finance.paidAt, "Da chi / per cosa", t.finance.method, "Importo", ""].map((h, i) => <th key={i} className={i === 3 ? "num" : ""}>{h}</th>)}</tr></thead>
            <tbody>
              {pays.map((p) => {
                const left = p.amount_cents - (refunded.get(p.id) ?? 0);
                const name = ledger.contacts.get(p.contact_id ?? "")?.display_name;
                const event = dealLabel(p.opportunity_id);
                return (
                  <tr key={p.id}>
                    <td className="whitespace-nowrap text-muted">{formatDateTime(p.paid_at)}</td>
                    <td>
                      {name ? <Link className="font-medium hover:underline" href={`/contacts/${p.contact_id}`}>{name}</Link> : <span className="text-muted">Cliente non indicato</span>}
                      <span className="block text-xs text-muted">
                        {p.booking_id ? <Link className="underline" href={`/bookings/${p.booking_id}`}>{t.finance.booking}</Link> : event ? <Link className="underline" href={`/sales/${p.opportunity_id}`}>{event}</Link> : null}
                        {p.reference ? ` ${p.reference}` : ""}
                      </span>
                    </td>
                    <td>{t.finance.methods[p.method as keyof typeof t.finance.methods]} {p.kind === "refund" && <Badge tone="brand">{t.finance.kindRefund}</Badge>}{(refunded.get(p.id) ?? 0) > 0 && <Badge tone="warning">{t.finance.refunded}</Badge>}</td>
                    <td className={`num text-[15px] font-semibold ${p.kind === "refund" ? "text-brand" : ""}`}>{p.kind === "refund" ? "−" : ""}{formatEuro(p.amount_cents)}{p.fee_cents !== 0 && <span className="block text-xs font-normal text-muted">compenso {formatEuro(p.fee_cents)}</span>}</td>
                    <td className="whitespace-nowrap text-right">
                      <div className="flex justify-end gap-1.5">
                        {!name && <LinkContactButton entity={p.booking_id ? "booking" : "payment"} id={p.booking_id ?? p.id} />}
                        <PaymentButtons def={{ id: p.id, amountCents: p.amount_cents, vatRate: p.vat_rate, method: p.method, paidAt: p.paid_at, reference: p.reference, source: p.source }} />
                        {p.kind === "payment" && left > 0 && <RefundButton paymentId={p.id} remaining={(left / 100).toFixed(2).replace(".", ",")} />}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : <EmptyState title={origin ? "Nessun incasso per questa origine nel periodo." : t.finance.emptyPayments} hint={origin ? undefined : t.finance.emptyPaymentsHint} />}
        {pays.length > 0 && <p className="border-t border-border bg-subtle px-5 py-3.5 text-sm text-muted">Totale: <span className="font-medium text-foreground">{formatEuro(now.collected)}</span> · di cui IVA {formatEuro(now.vat)}</p>}
      </Card>
    );
  } else {
    const total = exps.reduce((a, e) => a + e.total_cents, 0);
    const def = (e: LedgerExpense) => ({ id: e.id, spent_on: e.spent_on, supplier: e.supplier, description: e.description, net_cents: e.net_cents, vat_cents: e.vat_cents, payment_status: e.payment_status, category_id: e.category_id, opportunity_id: e.opportunity_id });
    body = (
      <Card className="overflow-x-auto">
        {exps.length ? (
          <table className="data-table">
            <thead><tr>{[t.finance.date, "Spesa", t.finance.event, "Importo", t.finance.status, ""].map((h, i) => <th key={i} className={i === 3 ? "num" : ""}>{h}</th>)}</tr></thead>
            <tbody>
              {exps.map((e) => (
                <tr key={e.id}>
                  <td className="whitespace-nowrap text-muted">{formatDate(e.spent_on)}</td>
                  <td><span className="font-medium">{e.category}</span><span className="block text-xs text-muted">{[e.supplier, e.description].filter(Boolean).join(" · ")}</span></td>
                  <td>{e.opportunity_id ? <Link href={`/sales/${e.opportunity_id}`} className="underline">{dealLabel(e.opportunity_id) ?? "Evento"}</Link> : <span className="text-muted">Generale</span>}</td>
                  <td className="num text-[15px] font-semibold">{formatEuro(e.total_cents)}{e.vat_cents > 0 && <span className="block text-xs font-normal text-muted">IVA {formatEuro(e.vat_cents)}</span>}</td>
                  <td><Badge tone={e.payment_status === "paid" ? "success" : "warning"}>{e.payment_status === "paid" ? t.finance.paid : t.finance.unpaid}</Badge></td>
                  <td className="text-right">
                    <ActionMenu size="sm">
                      {e.payment_status === "unpaid" && <form action={setExpensePaid.bind(null, e.id)}><button type="submit" className={menuItemClass}>{t.finance.markPaid}</button></form>}
                      <EditExpenseButton def={def(e)} categories={categories} events={events} />
                      <ConfirmButton menu label={t.common.delete} title="Eliminare la spesa?" body="L'operazione non è reversibile." action={deleteExpense.bind(null, e.id)} />
                    </ActionMenu>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <EmptyState title={t.finance.emptyExpenses} hint={t.finance.emptyExpensesHint} />}
        {exps.length > 0 && <p className="border-t border-border bg-subtle px-5 py-3.5 text-sm text-muted">Totale: <span className="font-medium text-foreground">{formatEuro(total)}</span></p>}
      </Card>
    );
  }

  return (
    <>
      <PageHeader title={t.finance.title} actions={<><NewExpenseButton variant="secondary" categories={categories} events={events} /><RecordPaymentButton events={events} /></>} />
      <Tabs items={tabs} />
      {(tab === "summary" || tab === "payments") && (
        <div className="mb-3"><OriginSelect current={origin} keep={{ tab, range: range.key, ...(range.key === "custom" ? { from: range.fromStr, to: range.toStr } : {}) }} /></div>
      )}
      <RangeBar base="/finance" range={range} keep={{ tab, ...keep }} />
      {body}
    </>
  );
}
