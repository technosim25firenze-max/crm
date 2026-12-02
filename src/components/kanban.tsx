"use client";
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Search } from "lucide-react";
import { NewLeadInStage } from "@/components/opportunity-form";
import { parseKind } from "@/lib/pipelines";
import Link from "@/components/nav-link";
import { useNav } from "@/components/nav-provider";
import { Badge, Input } from "@/components/ui";
import { CloseDealDialog } from "@/components/close-deal-dialog";
import { LostDialog } from "@/components/lost-dialog";
import { ContactActions } from "@/components/contact-actions";
import { useDragScroll } from "@/components/drag-scroll";
import { moveOpportunity } from "@/lib/actions/sales";
import { formatDate, formatEuro } from "@/lib/format";
import { relativeDay } from "@/lib/leads";
import { searchRows } from "@/lib/search";
import { CONTACT_STAGES, NEVER_STALE_STAGES, STALE_CARD, type Staleness } from "@/lib/staleness";
import { t } from "@/lib/i18n/it";

export interface KStage { id: string; name: string; kind: "open" | "won" | "lost" }
export interface KItem {
  id: string; title: string; person: string | null; phone: string | null; email: string | null; menu?: React.ReactNode; stage_id: string;
  /** Valore base (senza catering a parte) e totale mostrato. */
  value_cents: number | null; vat_cents: number | null; total_cents: number | null; collected_cents: number | null; event: string | null; event_date: string | null; attendees: number | null;
  stale: Staleness; last_contact_at: string; last_contact_day: string; next_task: string | null; next_due: string | null;
}

const MEMORY = "ts25.board";
type Memory = { q: string; due: boolean; x: number; y: Record<string, number> };
const recall = (key: string): Memory | null => { try { return JSON.parse(sessionStorage.getItem(`${MEMORY}.${key}`) ?? "null"); } catch { return null; } };

/**
 * Bacheca: una colonna per fase. Un clic sulla scheda la apre; si trascina per cambiare fase (con "Annulla").
 * Filtro istantaneo ("/" per scriverci), e tornando dalla scheda si ritrovano filtro e scorrimento.
 */
export function Kanban({ stages, initial, canPay, today, board: key }: { stages: KStage[]; initial: KItem[]; canPay: boolean; today: string; board: string }) {
  const [items, setItems] = useState(initial);
  // Dopo una creazione/modifica la pagina porta nuovi dati dal server: la bacheca li mostra subito senza ricaricare.
  const [seen, setSeen] = useState(initial);
  if (initial !== seen) { setSeen(initial); setItems(initial); }
  const [q, setQ] = useState("");
  const [dueOnly, setDueOnly] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ id: string; from: string; text: string } | null>(null);
  const [lost, setLost] = useState<{ id: string; stage: string } | null>(null);
  const [closing, setClosing] = useState<{ id: string; stageId: string; name: string; totalCents: number | null; vatCents?: number | null; canPay: boolean } | null>(null);
  const [, start] = useTransition();
  const [over, setOver] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const { ref: board, start: startDragScroll } = useDragScroll<HTMLDivElement>();
  const router = useRouter();
  const nav = useNav();
  const search = useRef<HTMLInputElement>(null);
  const columns = useRef(new Map<string, HTMLDivElement>());

  // Ripristino di filtro e posizione (solo nel browser, dopo il primo disegno).
  useLayoutEffect(() => {
    const m = recall(key);
    if (!m) return;
    sessionStorage.removeItem(`${MEMORY}.${key}`); // vale solo per il ritorno dalla scheda
    setQ(m.q); setDueOnly(m.due); // eslint-disable-line react-hooks/set-state-in-effect
    requestAnimationFrame(() => {
      if (board.current) board.current.scrollLeft = m.x;
      columns.current.forEach((el, id) => { el.scrollTop = m.y[id] ?? 0; });
    });
  }, [key, board]);
  function remember() {
    const y = Object.fromEntries([...columns.current].map(([id, el]) => [id, el.scrollTop]));
    sessionStorage.setItem(`${MEMORY}.${key}`, JSON.stringify({ q, due: dueOnly, x: board.current?.scrollLeft ?? 0, y } satisfies Memory));
  }
  useEffect(() => {
    const slash = (e: KeyboardEvent) => {
      if (e.key !== "/" || (e.target as HTMLElement).closest("input,textarea,select,[role=dialog]")) return;
      e.preventDefault(); search.current?.focus();
    };
    document.addEventListener("keydown", slash);
    return () => document.removeEventListener("keydown", slash);
  }, []);
  useEffect(() => {
    if (!undo) return;
    const h = setTimeout(() => setUndo(null), 6000);
    return () => clearTimeout(h);
  }, [undo]);

  const needsAction = (i: KItem) => (i.next_due != null && i.next_due <= today) || i.stale != null;
  const openIds = new Set(stages.filter((s) => s.kind === "open").map((s) => s.id));
  const dueCount = items.filter((i) => openIds.has(i.stage_id) && needsAction(i)).length;
  const visible = searchRows(dueOnly ? items.filter((i) => openIds.has(i.stage_id) && needsAction(i)) : items, q, (i) => ({
    names: [i.title, i.person], other: [i.event, i.email], phones: [i.phone],
  }));

  function move(id: string, stageId: string, lostReason?: string, silent = false) {
    const from = items.find((i) => i.id === id);
    if (!from) return;
    // La scheda torna bianca subito, senza aspettare il server.
    const target = stages.find((s) => s.id === stageId)?.name ?? "";
    const fresh = CONTACT_STAGES.includes(target) ? { stale: null, last_contact_day: today } : NEVER_STALE_STAGES.includes(target) ? { stale: null } : {};
    setItems((cur) => cur.map((i) => (i.id === id ? { ...i, stage_id: stageId, ...fresh } : i)));
    setError(null); setUndo(null);
    start(async () => {
      const r = await moveOpportunity(id, stageId, lostReason);
      if (!r.ok) { setItems((cur) => cur.map((i) => (i.id === id ? from : i))); setError(r.error ?? t.common.genericError); return; }
      // Annullare non si propone per una scheda che era "non interessato": servirebbe di nuovo il motivo.
      if (!silent && stages.find((s) => s.id === from.stage_id)?.kind !== "lost") setUndo({ id, from: from.stage_id, text: `${from.title} → ${stages.find((s) => s.id === stageId)?.name}` });
    });
  }
  function requestMove(id: string, stageId: string) {
    const item = items.find((i) => i.id === id);
    if (!item || item.stage_id === stageId) return;
    const stage = stages.find((s) => s.id === stageId);
    if (stage?.kind === "lost") { setLost({ id, stage: stageId }); return; }
    if (stage?.kind === "won" && item.value_cents == null) { setClosing({ id, stageId, name: item.title, totalCents: item.value_cents, vatCents: item.vat_cents, canPay }); return; }
    move(id, stageId);
  }
  function open(e: React.MouseEvent | React.KeyboardEvent, id: string) {
    // I clic dentro menu e finestre (montati altrove ma "figli" per React) e sui controlli non aprono la scheda.
    const target = e.target as HTMLElement;
    if (!e.currentTarget.contains(target) || (target !== e.currentTarget && target.closest("a,button,select,input"))) return;
    if (window.getSelection()?.toString()) return;
    remember();
    const href = `/sales/${id}`;
    if (e.metaKey || e.ctrlKey) { window.open(href, "_blank"); return; }
    if (nav) nav.go(href); else router.push(href);
  }

  const total = (list: KItem[]) => list.reduce((a, i) => a + (i.total_cents ?? 0), 0);

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <Input ref={search} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") { setQ(""); e.currentTarget.blur(); } }}
            placeholder="Filtra la bacheca…  ( / )" aria-label="Filtra la bacheca" className="h-9 pl-9" />
        </div>
        <button type="button" aria-pressed={dueOnly} onClick={() => setDueOnly(!dueOnly)}
          className={`h-9 rounded-full border px-3 text-[13px] font-medium transition-colors ${dueOnly ? "border-brand bg-brand text-white" : "border-border bg-surface text-muted hover:text-foreground"}`}>
          Da seguire <span className="tabular-nums">({dueCount})</span>
        </button>
        {error && <p role="alert" className="text-sm text-brand">{error}</p>}
      </div>
      <div ref={board} className="flex gap-3 overflow-x-auto pb-3">
        {stages.map((s) => {
          const col = visible.filter((i) => i.stage_id === s.id);
          const sum = total(col);
          return (
            <section key={s.id} aria-label={s.name}
              onDragOver={(e) => { e.preventDefault(); setOver(s.id); }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null); }}
              onDrop={(e) => { e.preventDefault(); setOver(null); setDragging(null); requestMove(e.dataTransfer.getData("text/plain"), s.id); }}
              // Un clic sullo spazio vuoto della colonna crea un lead in quella fase.
              onClick={(e) => { const el = e.target as HTMLElement; if (e.currentTarget.contains(el) && !el.closest("article,a,button,select,input")) setAdding(s.id); }}
              className={`flex max-h-[max(24rem,calc(100dvh-15rem))] min-h-96 w-68 shrink-0 flex-col rounded-card border bg-subtle p-2 transition-colors ${over === s.id && dragging ? "border-brand bg-brand-soft" : "border-border"}`}>
              <header className="mb-2 px-1.5 pt-1">
                <h3 className="flex items-center gap-2 text-[13px] font-semibold">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${s.kind === "won" ? "bg-success" : s.kind === "lost" ? "bg-muted/50" : "bg-brand/70"}`} />
                  <span className="truncate">{s.name}</span>
                  <span className="ml-auto text-xs font-normal text-muted tabular-nums">{col.length}</span>
                </h3>
                {sum > 0 && <p className="mt-0.5 pl-4 text-xs text-muted tabular-nums">{formatEuro(sum)}</p>}
              </header>
              {/* Scorrono solo le schede: titolo e totale della colonna restano fermi. */}
              <div ref={(el) => { if (el) columns.current.set(s.id, el); else columns.current.delete(s.id); }} className="min-h-16 flex-1 cursor-pointer space-y-2 overflow-y-auto">
                {col.map((i) => {
                  const late = i.next_due != null && i.next_due < today;
                  const meta = [i.event, i.event_date ? formatDate(i.event_date) : null, i.attendees ? `${i.attendees} pers.` : null].filter(Boolean).join(" · ");
                  return (
                    <article key={i.id} draggable tabIndex={0} onClick={(e) => open(e, i.id)} onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) open(e, i.id); }}
                      onDragStart={(e) => { e.dataTransfer.setData("text/plain", i.id); e.dataTransfer.effectAllowed = "move"; setDragging(i.id); startDragScroll(); }}
                      onDragEnd={() => { setDragging(null); setOver(null); }}
                      className={`cursor-pointer rounded-control border p-3 text-sm shadow-card transition-[border-color,box-shadow,opacity] hover:border-foreground/25 hover:shadow-pop active:cursor-grabbing ${i.stale ? STALE_CARD[i.stale] : "border-border bg-surface"} ${dragging === i.id ? "opacity-40" : ""}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link href={`/sales/${i.id}`} onClick={remember} draggable={false} className="block break-words text-[15px] font-semibold leading-snug tracking-[-0.01em]">{i.title}</Link>
                          {i.person && i.person !== i.title && <p className="truncate text-[13px]">{i.person}</p>}
                        </div>
                        {i.menu}
                      </div>
                      {meta && <p className="mt-0.5 text-xs text-muted">{meta}</p>}
                      {i.next_task && (
                        <p className="mt-2 flex items-center gap-1.5 text-xs">
                          <Badge tone={late ? "brand" : i.next_due === today ? "warning" : "neutral"} className="shrink-0">{i.next_due ? relativeDay(i.next_due, today) : "da fare"}</Badge>
                          <span className="truncate">{i.next_task}</span>
                        </p>
                      )}
                      {i.total_cents != null && (
                        <p className="mt-2 text-xs font-medium tabular-nums">{formatEuro(i.total_cents)}
                          {i.collected_cents != null && i.total_cents > 0 && <span className={`font-normal ${i.collected_cents >= i.total_cents ? "text-success" : "text-muted"}`}> · {formatEuro(i.collected_cents)} {t.sales.paid}</span>}
                        </p>
                      )}
                      <div className="mt-2 flex items-end justify-between gap-2">
                        <ContactActions phone={i.phone} email={i.email} compact />
                        {s.kind === "open" && <span className="ml-auto text-xs text-muted" title="Ultimo contatto">{relativeDay(i.last_contact_day, today)}</span>}
                      </div>
                      {/* Su tablet il trascinamento non è disponibile: selettore alternativo */}
                      <select aria-label={t.sales.move} value={i.stage_id} onChange={(e) => requestMove(i.id, e.target.value)}
                        className="mt-2 hidden h-9 w-full rounded-control border border-border bg-surface px-2 text-xs [@media(pointer:coarse)]:block">
                        {stages.map((st) => <option key={st.id} value={st.id}>{st.name}</option>)}
                      </select>
                    </article>
                  );
                })}
                {!col.length && (q || dueOnly) && <p className="rounded-control border border-dashed border-border px-3 py-4 text-center text-xs text-muted">Nessun risultato</p>}
                <button type="button" onClick={() => setAdding(s.id)} aria-label={`${t.sales.newOpp}: ${s.name}`}
                  className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-control border border-dashed border-border px-3 py-3 text-xs text-muted transition-colors hover:border-foreground/25 hover:bg-hover hover:text-foreground">
                  <Plus size={13} aria-hidden="true" />{t.sales.newOpp}
                </button>
              </div>
            </section>
          );
        })}
      </div>

      {undo && (
        <div role="status" className="fixed bottom-5 left-1/2 z-30 flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-4 rounded-control bg-foreground px-4 py-2.5 text-sm text-background shadow-pop [animation:fade-in_var(--duration)_ease-out]">
          <span className="truncate">{undo.text}</span>
          <button type="button" className="shrink-0 font-semibold underline underline-offset-2" onClick={() => move(undo.id, undo.from, undefined, true)}>Annulla</button>
        </div>
      )}
      <NewLeadInStage stageId={adding} stageName={stages.find((s) => s.id === adding)?.name} kind={parseKind(key)} onClose={() => setAdding(null)} />
      <CloseDealDialog target={closing} onClose={() => setClosing(null)}
        onDone={(r) => {
          setItems((cur) => cur.map((i) => (i.id === r.id ? { ...i, stage_id: r.stageId, value_cents: r.totalCents, vat_cents: r.vatCents, total_cents: r.totalCents + Math.max(0, (i.total_cents ?? 0) - (i.value_cents ?? 0)), collected_cents: canPay ? (i.collected_cents ?? 0) + r.collectedCents : null } : i)));
          setClosing(null);
        }} />
      <LostDialog open={!!lost} onClose={() => setLost(null)} onPick={(reason) => { if (lost) move(lost.id, lost.stage, reason); setLost(null); }} />
    </>
  );
}
