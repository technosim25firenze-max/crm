import { Card } from "@/components/ui";
import { formatEuro } from "@/lib/format";

/** Riquadro con intestazione: titolo, riga di spiegazione e un valore o un'azione a destra. */
export function Panel({ title, hint, aside, children, className }: { title: string; hint?: string; aside?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <Card className={className}>
      <header className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
        <div>
          <h2 className="text-[15px] font-semibold tracking-[-0.01em]">{title}</h2>
          {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
        </div>
        {aside && <div className="shrink-0 text-lg tabular-nums">{aside}</div>}
      </header>
      {children}
    </Card>
  );
}

/** Classifica a barre (importi in centesimi): nome, importo e quota sul totale. */
export function BarList({ rows }: { rows: [string, number][] }) {
  const sorted = [...rows].sort((a, b) => b[1] - a[1]);
  const total = sorted.reduce((a, [, v]) => a + Math.max(0, v), 0);
  const max = Math.max(1, ...sorted.map(([, v]) => v));
  if (!sorted.length) return <p className="px-5 py-10 text-center text-sm text-muted">Nessun dato nel periodo.</p>;
  return (
    <ul className="space-y-3.5 p-5">
      {sorted.map(([name, v]) => (
        <li key={name}>
          <div className="flex items-baseline gap-3 text-sm">
            <span className="truncate">{name}</span>
            <span className="ml-auto font-medium tabular-nums">{formatEuro(v)}</span>
            <span className="w-10 text-right text-xs text-muted tabular-nums">{total ? Math.round(Math.max(0, v) / total * 100) : 0}%</span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-subtle"><div className="reveal h-full rounded-full bg-foreground/70" style={{ width: `${Math.max(0, v) / max * 100}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}
