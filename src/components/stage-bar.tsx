"use client";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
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
  const [busy, start] = useTransition();
  const [shown, setShown] = useOptimistic(current);
  const active = useRef<HTMLButtonElement>(null);
  useEffect(() => { active.current?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [current]);

  const run = (stageId: string, reason?: string) => start(async () => {
    setShown(stageId); setError(null);
    const r = await moveOpportunity(id, stageId, reason);
    if (!r.ok) setError(r.error ?? t.common.genericError);
  });
  return (
    <div className="mb-6">
      <div role="group" aria-label={t.sales.stage} className="flex gap-1 overflow-x-auto pb-1">
        {stages.map((s) => {
          const on = s.id === shown;
          const tone = !on ? "border-border bg-surface text-muted hover:border-foreground/30 hover:text-foreground"
            : s.kind === "won" ? "border-success bg-success text-background" : s.kind === "lost" ? "border-foreground bg-foreground text-background" : "border-brand bg-brand text-white";
          return (
            <button key={s.id} ref={on ? active : undefined} type="button" aria-pressed={on} disabled={busy}
              onClick={() => { if (on) return; if (s.kind === "lost") setLost(s.id); else if (s.kind === "won" && totalCents == null) setClosing(s.id); else run(s.id); }}
              className={`h-8 shrink-0 whitespace-nowrap rounded-full border px-3 text-[13px] font-medium transition-colors ${tone}`}>{s.name}</button>
          );
        })}
      </div>
      {error && <p role="alert" className="mt-1 text-xs text-brand">{error}</p>}
      <LostDialog open={!!lost} onClose={() => setLost(null)} onPick={(r) => { if (lost) run(lost, r); setLost(null); }} />
      <CloseDealDialog target={closing ? { id, stageId: closing, name, totalCents, vatCents, canPay } : null} onClose={() => setClosing(null)} onDone={() => setClosing(null)} />
    </div>
  );
}
