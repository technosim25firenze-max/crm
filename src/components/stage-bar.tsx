"use client";
import { Fragment, useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { Check } from "lucide-react";
import { CloseDealDialog } from "@/components/close-deal-dialog";
import { LostDialog } from "@/components/lost-dialog";
import { moveOpportunity } from "@/lib/actions/sales";
import { t } from "@/lib/i18n/it";

/** Fasi in fila nella scheda: un clic sposta il lead. "Non interessato" chiede il motivo, "Prenotato" il valore se manca. */
export function StageBar({ id, name, stages, current, totalCents, vatCents, canPay }: {
  id: string; name: string; stages: { id: string; name: string; kind: string }[]; current: string; totalCents: number | null; vatCents: number | null; canPay: boolean;
}) {
  const [closing, setClosing] = useState<string | null>(null);
  const [lost, setLost] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // I pulsanti restano sempre attivi: un clic vale subito, i salvataggi si accodano in ordine.
  const [, start] = useTransition();
  const [shown, setShown] = useOptimistic(current);
  const active = useRef<HTMLButtonElement>(null);
  useEffect(() => { active.current?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [current]);

  const run = (stageId: string, reason?: string) => start(async () => {
    setShown(stageId); setError(null);
    const r = await moveOpportunity(id, stageId, reason);
    if (!r.ok) setError(r.error ?? t.common.genericError);
  });
  // La barra segna il percorso: fasi superate, fase attuale, fasi da fare. "Non interessato" non segna avanzamento.
  const at = stages.findIndex((s) => s.id === shown);
  // Anche le fasi dopo "Non interessato" (es. "Da riattivare") non sono un avanzamento.
  const progressed = stages[at]?.kind !== "lost" && !stages.slice(0, Math.max(at, 0)).some((s) => s.kind === "lost");
  return (
    <div className="mb-6">
      <div className="glass rounded-card border border-border shadow-card">
        <div role="group" aria-label={t.sales.stage} className="flex items-stretch overflow-x-auto px-1.5">
          {stages.map((s, i) => {
            const on = i === at, done = progressed && i < at && s.kind === "open";
            const bar = on ? (s.kind === "won" ? "bg-success" : s.kind === "lost" ? "bg-foreground" : "bg-brand") : done ? (stages[at]?.kind === "won" ? "bg-success/50" : "bg-brand/40") : "bg-border";
            return (
              <Fragment key={s.id}>
                {i > 0 && <span aria-hidden="true" className="select-none self-center px-0.5 text-base font-light text-muted/45">/</span>}
                <button ref={on ? active : undefined} type="button" aria-pressed={on}
                  onClick={() => { if (on) return; if (s.kind === "lost") setLost(s.id); else if (s.kind === "won" && totalCents == null) setClosing(s.id); else run(s.id); }}
                  className="group flex flex-1 shrink-0 cursor-pointer flex-col items-center gap-2 pt-3 text-[13px] whitespace-nowrap">
                  <span className={`flex items-center gap-1 rounded-control px-2.5 py-1 transition-colors ${on ? (s.kind === "won" ? "bg-success-soft font-semibold text-success" : s.kind === "lost" ? "bg-hover font-semibold" : "bg-brand-soft font-semibold text-brand") : done ? "font-medium text-foreground group-hover:bg-hover" : "text-muted group-hover:bg-hover group-hover:text-foreground"}`}>
                    {(done || (on && s.kind === "won")) && <Check size={13} aria-hidden="true" />}{s.name}
                  </span>
                  <span aria-hidden="true" className={`mb-1.5 h-1 w-full rounded-full transition-colors ${bar}`} />
                </button>
              </Fragment>
            );
          })}
        </div>
      </div>
      {error && <p role="alert" className="mt-1 text-xs text-brand">{error}</p>}
      <LostDialog open={!!lost} onClose={() => setLost(null)} onPick={(r) => { if (lost) run(lost, r); setLost(null); }} />
      <CloseDealDialog target={closing ? { id, stageId: closing, name, totalCents, vatCents, canPay } : null} onClose={() => setClosing(null)} onDone={() => setClosing(null)} />
    </div>
  );
}
