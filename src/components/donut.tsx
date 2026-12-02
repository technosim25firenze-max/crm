import Link from "@/components/nav-link";
import type { Slice } from "@/lib/acquisition";

/** Torta ad anello con legenda: ogni voce ha valore e percentuale scritti, il colore non è l'unico indizio. */
export function Donut({ data, format = String, caption }: { data: Slice[]; format?: (v: number) => string; caption: string }) {
  const total = data.reduce((a, x) => a + x.value, 0);
  if (!total) return <p className="px-5 py-10 text-center text-sm text-muted">Nessun dato nel periodo.</p>;
  const starts = data.map((_, i) => data.slice(0, i).reduce((a, x) => a + x.value, 0) / total * 100);
  const gap = data.length > 1 ? 0.6 : 0;
  return (
    <div className="flex flex-col items-center gap-6 p-5 sm:flex-row">
      <div className="blur-in relative h-44 w-44 shrink-0">
        <svg viewBox="0 0 42 42" className="h-full w-full -rotate-90" aria-hidden="true">
          {data.map((x, i) => (
            <circle key={x.label} cx="21" cy="21" r="15.9155" fill="none" strokeWidth="6" pathLength="100" style={{ stroke: x.color }}
              strokeDasharray={`${Math.max(0.2, x.value / total * 100 - gap)} 100`} strokeDashoffset={-starts[i]}>
              <title>{`${x.label}: ${format(x.value)}`}</title>
            </circle>
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-xl tabular-nums tracking-[-0.01em]">{format(total)}</span>
          <span className="text-xs text-muted">{caption}</span>
        </div>
      </div>
      <ul className="w-full min-w-0 text-sm">
        {data.map((x) => (
          <li key={x.label} className="flex items-center gap-2.5 border-b border-border py-2 last:border-0">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: x.color }} />
            {x.href ? <Link href={x.href} className="truncate hover:underline">{x.label}</Link> : <span className="truncate">{x.label}</span>}
            <span className="ml-auto shrink-0 font-medium tabular-nums">{format(x.value)}</span>
            <span className="w-10 shrink-0 text-right text-xs text-muted tabular-nums">{Math.round(x.value / total * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
