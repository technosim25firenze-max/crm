"use client";
import { useId } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export interface Point { label: string; [series: string]: string | number }
export interface Series { key: string; label: string; color: "success" | "brand" | "warning" | "info" | "violet" }

const eur = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", useGrouping: "always" });
const short = new Intl.NumberFormat("it-IT", { notation: "compact", maximumFractionDigits: 1 });

/** Andamento nel tempo (importi in centesimi): curve morbide con sfumatura, valori al passaggio del puntatore. */
export function TrendChart({ data, series, height = 260 }: { data: Point[]; series: Series[]; height?: number }) {
  const id = useId();
  return (
    <div>
      <ul className="mb-2 flex flex-wrap gap-4 px-1 text-xs text-muted">
        {series.map((s) => <li key={s.key} className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: `var(--${s.color})` }} />{s.label}</li>)}
      </ul>
      <div style={{ height }} role="img" aria-label={data.map((d) => `${d.label}: ${series.map((s) => `${s.label} ${eur.format(Number(d[s.key]) / 100)}`).join(", ")}`).join("; ")}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <defs>{series.map((s) => (
              <linearGradient key={s.key} id={`${id}${s.key}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={`var(--${s.color})`} stopOpacity={0.32} /><stop offset="1" stopColor={`var(--${s.color})`} stopOpacity={0} /></linearGradient>
            ))}</defs>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} stroke="var(--muted)" tickMargin={8} />
            <YAxis tickLine={false} axisLine={false} fontSize={12} stroke="var(--muted)" width={48} tickFormatter={(v: number) => short.format(v / 100)} />
            <Tooltip cursor={{ stroke: "var(--border)" }} formatter={(v, name) => [eur.format(Number(v) / 100), name]}
              contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: "var(--radius-control)", fontSize: 13 }} labelStyle={{ color: "var(--muted)" }} itemStyle={{ padding: 0 }} />
            {series.map((s) => <Area key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={`var(--${s.color})`} strokeWidth={2} fill={`url(#${id}${s.key})`} animationDuration={900} activeDot={{ r: 4, strokeWidth: 0 }} />)}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
