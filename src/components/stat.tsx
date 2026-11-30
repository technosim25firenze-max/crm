import { useId } from "react";
import { ArrowDownRight, ArrowUpRight, type LucideIcon } from "lucide-react";
import Link from "@/components/nav-link";
import { Card } from "@/components/ui";
import { AnimatedNumber, type NumberFormat } from "@/components/animated-number";
import { scalePoints, smoothPath } from "@/lib/chart";
import { cn } from "@/lib/utils";

const TONES = { brand: "text-brand", success: "text-success", warning: "text-warning", info: "text-info", violet: "text-violet" } as const;
export type Tone = keyof typeof TONES;

/** Mini andamento: curva con sfumatura e punto sull'ultimo valore. */
export function Sparkline({ values, className }: { values: number[]; className?: string }) {
  const id = useId();
  const points = scalePoints(values);
  const line = smoothPath(points);
  if (!line) return null;
  return (
    <div className={className} aria-hidden="true">
     <div className="relative h-14">
      <div className="reveal h-full">
        <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="h-full w-full overflow-visible">
          <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="currentColor" stopOpacity="0.35" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></linearGradient></defs>
          <path d={`${line} L 100 40 L 0 40 Z`} fill={`url(#${id})`} />
          <path d={line} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinecap="round" />
        </svg>
      </div>
      <span className="blur-in absolute -mr-1 -mt-1 h-2 w-2 rounded-full bg-current [animation-delay:800ms]" style={{ right: 0, top: `${(points.at(-1)![1] / 40) * 100}%` }} />
     </div>
    </div>
  );
}

/**
 * Numero in evidenza. `delta` = variazione percentuale (con `goodWhenDown` per le spese), `trend` = serie per il mini grafico.
 * Con `href` tutta la card porta al dettaglio.
 */
export function Stat({ label, value, format = "int", sub, href, icon: Icon, tone = "brand", delta, deltaLabel, goodWhenDown, trend }: {
  label: string; value: number; format?: NumberFormat; sub?: string; href?: string; icon?: LucideIcon; tone?: Tone;
  delta?: number | null; deltaLabel?: string; goodWhenDown?: boolean; trend?: number[];
}) {
  const up = (delta ?? 0) >= 0;
  const body = (
    <Card className={cn("flex h-full flex-col overflow-hidden p-5", href && "transition-[border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-foreground/25")}>
      <p className="flex items-center gap-2.5 text-sm text-foreground/75">
        {Icon && <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-hover", TONES[tone])}><Icon size={15} aria-hidden="true" /></span>}
        {label}
      </p>
      <p className="blur-in mt-3 text-[clamp(1.25rem,2.4vw,2.125rem)] font-normal leading-none tracking-[-0.01em] tabular-nums"><AnimatedNumber value={value} format={format} /></p>
      {(delta != null || sub) && (
        <p className="mt-2 flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
          {delta != null && (
            <span className={cn("inline-flex items-center gap-0.5 font-semibold", up !== !!goodWhenDown ? "text-success" : "text-brand")}>
              {up ? <ArrowUpRight size={13} aria-hidden="true" /> : <ArrowDownRight size={13} aria-hidden="true" />}{String(Math.abs(delta)).replace(".", ",")}%
            </span>
          )}
          {delta != null ? deltaLabel : sub}
        </p>
      )}
      {trend && trend.some(Boolean) && <Sparkline values={trend} className={cn("mt-auto pt-3", TONES[tone])} />}
    </Card>
  );
  return href ? <Link href={href} className="block h-full">{body}</Link> : body;
}
