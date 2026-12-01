import Link from "@/components/nav-link";
import { createClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth";
import { Euro, Megaphone, Receipt, TrendingUp } from "lucide-react";
import { Badge, Card, EmptyState, PageHeader, Tabs } from "@/components/ui";
import { Stat } from "@/components/stat";
import { RangeBar } from "@/components/range-bar";
import { TrendChart } from "@/components/charts";
import { ActionMenu, menuItemClass } from "@/components/action-menu";
import { ConfirmButton } from "@/components/forms";
import { LinkContactButton } from "@/components/booking-forms";
import { EditExpenseButton, NewExpenseButton, RecordPaymentButton, RefundButton, EditPaymentButton } from "@/components/finance-forms";
import { deleteExpense, setExpensePaid } from "@/lib/actions/finance";
import { previousRange, resolveRange } from "@/lib/dates";
import { growthPercent, lastMonths, periodResult } from "@/lib/finance";
import { loadLedger, loadOutstanding, type LedgerExpense, type LedgerPayment } from "@/lib/money-data";
import { loadFeeSettings } from "@/lib/settings";
import { loadEventOptions, loadExpenseCategories } from "@/lib/options";
import { sourceHref, sourceLabel, normalizeSource } from "@/lib/sources";
import { formatDate, formatDateTime, formatEuro, monthName, romeDayKey, romeMonthKey } from "@/lib/format";
import { t } from "@/lib/i18n/it";

export const metadata = { title: t.finance.title };

type Search = { tab?: string; range?: string; from?: string; to?: string };
const pct = (n: number) => String(n).replace(".", ",");

function List({ title, rows }: { title: string; rows: [string, number][] }) {
  return (
    <Card>
      <h2 className="border-b border-border px-4 py-3 text-sm font-semibold">{title}</h2>
      {rows.length ? <ul className="divide-y divide-border">{rows.sort((a, b) => b[1] - a[1]).map(([n, v]) => <li key={n} className="flex justify-between gap-3 px-4 py-2.5 text-sm"><span>{n}</span><span className="font-medium tabular-nums">{formatEuro(v)}</span></li>)}</ul>
        : <p className="px-4 py-6 text-center text-sm text-muted">{t.analytics.noData}</p>}
    </Card>
  );
}
const sumBy = <T,>(rows: T[], key: (r: T) => string, value: (r: T) => number): [string, number][] =>
  [...Map.groupBy(rows, key)].map(([k, list]) => [k, list.reduce((a, r) => a + value(r), 0)]);
const signed = (p: LedgerPayment) => (p.kind === "refund" ? -1 : 1) * p.amount_cents;

/** Soldi in un posto: risultato del periodo, incassi, spese e andamento nel tempo. Importi IVA inclusa. */
export default async function FinancePage({ searchParams }: { searchParams: Promise<Search> }) {
  await requirePermission("finance.view");
  const sp = await searchParams;
  const tab = sp.tab === "payments" || sp.tab === "expenses" ? sp.tab : "summary";
  const range = resolveRange(sp);
  const supabase = await createClient();
  const settings = await loadFeeSettings(supabase);
  const [ledger, categories, events] = await Promise.all([loadLedger(supabase, settings), loadExpenseCategories(supabase), loadEventOptions(supabase)]);

  const inPayments = (from: Date, to: Date) => ledger.payments.filter((p) => { const at = new Date(p.paid_at); return at >= from && at < to; });
  const inExpenses = (from: string, to: string) => ledger.expenses.filter((e) => e.spent_on >= from && e.spent_on <= to);
  const pays = inPayments(range.from, range.to), exps = inExpenses(range.fromStr, range.toStr);
  const now = periodResult(pays, exps);
  const tabs = (["summary", "payments", "expenses"] as const).map((k) => ({ href: `/finance?${new URLSearchParams({ tab: k, range: range.key, ...(range.key === "custom" ? { from: range.fromStr, to: range.toStr } : {}) })}`, label: t.finance.tabs[k], active: tab === k }));
  const dealLabel = (id: string | null) => (id ? ledger.byDeal.get(id)?.title : undefined);

  let body: React.ReactNode;
  if (tab === "summary") {
    const prev = previousRange(range);
    const before = periodResult(inPayments(prev.from, prev.to), inExpenses(romeDayKey(prev.from), romeDayKey(new Date(prev.to.getTime() - 1))));
    const growth = growthPercent(now.collected, before.collected);
    const outstanding = await loadOutstanding(supabase, ledger.deals, ledger.payments);

    // Andamento: ultimi 12 mesi, indipendente dal periodo scelto.
    const months = lastMonths(romeDayKey(new Date()), 12);
    const payMonths = Map.groupBy(ledger.payments, (p) => romeMonthKey(p.paid_at)), expMonths = Map.groupBy(ledger.expenses, (e) => e.spent_on.slice(0, 7));
    const history = months.map((k) => ({ k, ...periodResult(payMonths.get(k) ?? [], expMonths.get(k) ?? []) })).filter((r) => r.collected || r.expenses || r.feePaid);
    const trendMonths = months.map((k) => periodResult(payMonths.get(k) ?? [], expMonths.get(k) ?? []));

    // Per origine: lead creati nel periodo, quanti prenotati e quanto incassato nel periodo.
    const sourceOf = (p: LedgerPayment) => normalizeSource(ledger.byDeal.get(p.opportunity_id ?? "")?.source ?? ledger.contacts.get(p.contact_id ?? "")?.source);
    const sources = new Map<string, { leads: number; won: number; collected: number }>();
    const row = (s: string) => sources.get(s) ?? sources.set(s, { leads: 0, won: 0, collected: 0 }).get(s)!;
    ledger.deals.filter((d) => !d.booking_id && new Date(d.created_at) >= range.from && new Date(d.created_at) < range.to)
      .forEach((d) => { const r = row(normalizeSource(d.source)); r.leads++; if (d.stageKind === "won") r.won++; });
    pays.forEach((p) => { row(sourceOf(p)).collected += signed(p); });

    body = (
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          <Stat label="Incassato" value={now.collected} format="eur" icon={Euro} tone="success" delta={growth} deltaLabel={t.ranges.vsPrev} sub={`di cui IVA ${formatEuro(now.vat)}`} trend={trendMonths.map((r) => r.collected)} />
          <Stat label="Spese" value={now.expenses} format="eur" icon={Receipt} tone="warning" delta={growthPercent(now.expenses, before.expenses)} deltaLabel={t.ranges.vsPrev} goodWhenDown sub={now.stripeFees ? `di cui commissioni Stripe ${formatEuro(now.stripeFees)}` : undefined} trend={trendMonths.map((r) => r.expenses)} />
          <Stat label={`Compenso marketing ${pct(settings.percent)}%`} value={now.feeDue} format="eur" icon={Megaphone} tone="info" sub={`Pagato ${formatEuro(now.feePaid)} · su incassato IVA ${settings.on === "gross" ? "inclusa" : "esclusa"}`} trend={trendMonths.map((r) => r.feeDue)} />
          <Stat label="Risultato" value={now.result} format="eur" icon={TrendingUp} tone={now.result < 0 ? "brand" : "violet"} delta={growthPercent(now.result, before.result)} deltaLabel={t.ranges.vsPrev} sub="Prima delle imposte, IVA inclusa" trend={trendMonths.map((r) => r.result)} />
        </div>
        {(() => {
          const due = ledger.payments.reduce((a, p) => a + p.fee_cents, 0) - ledger.expenses.reduce((a, e) => a + (e.isFee ? e.total_cents : 0), 0);
          return due > 0 ? <p className="rounded-card border border-border bg-warning-soft px-4 py-3 text-sm">Compenso marketing ancora da pagare in totale: <strong>{formatEuro(due)}</strong>. Quando lo paghi, registralo come spesa nella categoria «Compenso marketing».</p> : null;
        })()}
        {history.length > 0 && (
          <Card className="overflow-x-auto">
            <h2 className="border-b border-border px-4 py-3 text-sm font-semibold">Andamento mensile</h2>
            <div className="p-4"><TrendChart data={history.map((r) => ({ label: monthName(r.k), collected: r.collected, costs: r.expenses + r.feeDue, result: r.result }))}
              series={[{ key: "collected", label: "Incassato", color: "success" }, { key: "costs", label: "Spese e compenso", color: "warning" }, { key: "result", label: "Risultato", color: "violet" }]} /></div>
            <table className="w-full text-right text-sm tabular-nums">
              <thead className="border-y border-border text-[13px] text-muted"><tr>{["Mese", "Incassato", "Spese", "Compenso", "Risultato"].map((h, i) => <th key={h} className={`px-4 py-2 font-medium ${i ? "" : "text-left"}`}>{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-border">{[...history].reverse().map((r) => (
                <tr key={r.k}><td className="px-4 py-2 text-left capitalize">{monthName(r.k)}</td><td className="px-4 py-2">{formatEuro(r.collected)}</td><td className="px-4 py-2">{formatEuro(r.expenses)}</td><td className="px-4 py-2">{formatEuro(r.feeDue)}</td><td className={`px-4 py-2 font-medium ${r.result < 0 ? "text-brand" : ""}`}>{formatEuro(r.result)}</td></tr>))}
              </tbody>
            </table>
          </Card>
        )}
        <div className="grid gap-4 lg:grid-cols-2">
          <List title="Spese per categoria" rows={[...sumBy(exps, (e) => e.category, (e) => e.total_cents), ...(now.stripeFees ? [["Commissioni Stripe", now.stripeFees] as [string, number]] : [])]} />
          <List title={t.finance.byMethod} rows={sumBy(pays, (p) => t.finance.methods[p.method as keyof typeof t.finance.methods] ?? p.method, signed)} />
        </div>
        {sources.size > 0 && (
          <Card className="overflow-x-auto">
            <h2 className="border-b border-border px-4 py-3 text-sm font-semibold">Da dove arrivano i clienti</h2>
            <table className="w-full text-right text-sm tabular-nums">
              <thead className="border-b border-border text-[13px] text-muted"><tr>{["Origine", "Nuovi lead", "Prenotati", "Incassato"].map((h, i) => <th key={h} className={`px-4 py-2 font-medium ${i ? "" : "text-left"}`}>{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-border">{[...sources].sort((a, b) => b[1].collected - a[1].collected || b[1].leads - a[1].leads).map(([s, r]) => (
                <tr key={s}><td className="px-4 py-2 text-left"><Link href={sourceHref(s)} className="font-medium hover:underline">{sourceLabel(s)}</Link></td><td className="px-4 py-2">{r.leads}</td><td className="px-4 py-2">{r.won}</td><td className="px-4 py-2 font-medium">{formatEuro(r.collected)}</td></tr>))}
              </tbody>
            </table>
          </Card>
        )}
        <Card>
          <h2 className="flex justify-between border-b border-border px-4 py-3 text-sm font-semibold">{t.finance.outstanding}<span className="tabular-nums">{formatEuro(outstanding.reduce((a, x) => a + x.due, 0))}</span></h2>
          {outstanding.length ? (
            <ul className="divide-y divide-border">{outstanding.map((x) => (
              <li key={x.key}><Link href={x.href} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-hover">
                <span className="min-w-0"><span className="block truncate font-medium">{x.label}</span>{x.date && <span className="text-xs text-muted">{formatDate(x.date)}</span>}</span>
                <span className="font-medium tabular-nums">{formatEuro(x.due)}</span></Link></li>))}
            </ul>
          ) : <EmptyState title={t.finance.nothingOutstanding} />}
        </Card>
      </div>
    );
  } else if (tab === "payments") {
    const refunded = new Map<string, number>();
    ledger.payments.filter((p) => p.kind === "refund" && p.refund_of).forEach((p) => refunded.set(p.refund_of!, (refunded.get(p.refund_of!) ?? 0) + p.amount_cents));
    body = (
      <Card className="overflow-x-auto">
        {pays.length ? (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-[13px] text-muted"><tr>{[t.finance.paidAt, "Da chi / per cosa", t.finance.method, "Importo", ""].map((h, i) => <th key={i} className="px-4 py-2.5 font-medium">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-border">
              {pays.map((p) => {
                const left = p.amount_cents - (refunded.get(p.id) ?? 0);
                const name = ledger.contacts.get(p.contact_id ?? "")?.display_name;
                const event = dealLabel(p.opportunity_id);
                return (
                  <tr key={p.id}>
                    <td className="whitespace-nowrap px-4 py-3">{formatDateTime(p.paid_at)}</td>
                    <td className="px-4 py-3">
                      {name ? <Link className="font-medium hover:underline" href={`/contacts/${p.contact_id}`}>{name}</Link> : <span className="text-muted">Cliente non indicato</span>}
                      <span className="block text-xs text-muted">
                        {p.booking_id ? <Link className="underline" href={`/bookings/${p.booking_id}`}>{t.finance.booking}</Link> : event ? <Link className="underline" href={`/sales/${p.opportunity_id}`}>{event}</Link> : null}
                        {p.reference ? ` ${p.reference}` : ""}
                      </span>
                    </td>
                    <td className="px-4 py-3">{t.finance.methods[p.method as keyof typeof t.finance.methods]} {p.kind === "refund" && <Badge tone="brand">{t.finance.kindRefund}</Badge>}{(refunded.get(p.id) ?? 0) > 0 && <Badge tone="warning">{t.finance.refunded}</Badge>}</td>
                    <td className={`whitespace-nowrap px-4 py-3 font-medium tabular-nums ${p.kind === "refund" ? "text-brand" : ""}`}>{p.kind === "refund" ? "−" : ""}{formatEuro(p.amount_cents)}{p.fee_cents !== 0 && <span className="block text-xs font-normal text-muted">compenso {formatEuro(p.fee_cents)}</span>}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="flex justify-end gap-1.5">
                        {!name && <LinkContactButton entity={p.booking_id ? "booking" : "payment"} id={p.booking_id ?? p.id} />}
                        <EditPaymentButton def={{ id: p.id, amountCents: p.amount_cents, vatRate: p.vat_rate, method: p.method, paidAt: p.paid_at, reference: p.reference, source: p.source }} />
                        {p.kind === "payment" && left > 0 && <RefundButton paymentId={p.id} remaining={(left / 100).toFixed(2).replace(".", ",")} />}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : <EmptyState title={t.finance.emptyPayments} hint={t.finance.emptyPaymentsHint} />}
        {pays.length > 0 && <p className="border-t border-border px-4 py-3 text-sm text-muted">Totale: <span className="font-medium text-foreground">{formatEuro(now.collected)}</span> · di cui IVA {formatEuro(now.vat)}</p>}
      </Card>
    );
  } else {
    const total = exps.reduce((a, e) => a + e.total_cents, 0);
    const def = (e: LedgerExpense) => ({ id: e.id, spent_on: e.spent_on, supplier: e.supplier, description: e.description, net_cents: e.net_cents, vat_cents: e.vat_cents, payment_status: e.payment_status, category_id: e.category_id, opportunity_id: e.opportunity_id });
    body = (
      <Card className="overflow-x-auto">
        {exps.length ? (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-[13px] text-muted"><tr>{[t.finance.date, "Spesa", t.finance.event, "Importo", t.finance.status, ""].map((h, i) => <th key={i} className="px-4 py-2.5 font-medium">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-border">
              {exps.map((e) => (
                <tr key={e.id}>
                  <td className="whitespace-nowrap px-4 py-3">{formatDate(e.spent_on)}</td>
                  <td className="px-4 py-3"><span className="font-medium">{e.category}</span><span className="block text-xs text-muted">{[e.supplier, e.description].filter(Boolean).join(" · ")}</span></td>
                  <td className="px-4 py-3">{e.opportunity_id ? <Link href={`/sales/${e.opportunity_id}`} className="underline">{dealLabel(e.opportunity_id) ?? "Evento"}</Link> : <span className="text-muted">Generale</span>}</td>
                  <td className="whitespace-nowrap px-4 py-3 font-medium tabular-nums">{formatEuro(e.total_cents)}{e.vat_cents > 0 && <span className="block text-xs font-normal text-muted">IVA {formatEuro(e.vat_cents)}</span>}</td>
                  <td className="px-4 py-3"><Badge tone={e.payment_status === "paid" ? "success" : "warning"}>{e.payment_status === "paid" ? t.finance.paid : t.finance.unpaid}</Badge></td>
                  <td className="px-2 py-2 text-right">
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
        {exps.length > 0 && <p className="border-t border-border px-4 py-3 text-sm text-muted">Totale: <span className="font-medium text-foreground">{formatEuro(total)}</span></p>}
      </Card>
    );
  }

  return (
    <>
      <PageHeader title={t.finance.title} actions={<><NewExpenseButton variant="secondary" categories={categories} events={events} /><RecordPaymentButton events={events} /></>} />
      <Tabs items={tabs} />
      <RangeBar base="/finance" range={range} keep={{ tab }} />
      {body}
    </>
  );
}
