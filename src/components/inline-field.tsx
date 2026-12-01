"use client";
import { DateInput } from "@/components/date-input";
import { useOptimistic, useRef, useState, useTransition } from "react";
import type { ActionState } from "@/lib/actions/shared";
import { t } from "@/lib/i18n/it";

const NEW = "__new__";

/** Riga dettaglio modificabile sul posto: clic sul valore → campo; clic fuori (o Invio) salva, Esc annulla. */
export function InlineField({ extra, action, label, display, value, type = "text", options, inputMode, placeholder }: {
  /** Server action già legata al record e al campo: riceve il testo scritto. */
  /** Elemento accanto al valore (es. collegamento a un elenco). */
  extra?: React.ReactNode; action: (raw: string) => Promise<ActionState>; label: string; display: React.ReactNode; value: string;
  type?: "text" | "date" | "select" | "combo" | "email" | "tel"; options?: { value: string; label: string }[]; inputMode?: "decimal" | "numeric"; placeholder?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // Per i menu: il valore scelto si vede subito, finché non arrivano i dati aggiornati dal server.
  const [optimistic, setOptimistic] = useOptimistic<string | null>(null);
  const done = useRef(false);
  const [creating, setCreating] = useState(false);

  function open() { setDraft(value); setError(null); done.current = false; setCreating(false); setEditing(true); }
  function save(next: string = draft) {
    if (done.current) return;
    done.current = true;
    if (next.trim() === value.trim()) { setEditing(false); return; }
    const chosen = type === "select" || type === "combo" ? (options?.find((o) => o.value === next)?.label ?? (next.trim() || "—")) : null;
    if (chosen !== null) setEditing(false);
    start(async () => {
      if (chosen !== null) setOptimistic(chosen);
      const r = await action(next);
      if (r.error) { setError(r.error); done.current = false; setEditing(true); }
      // Gli altri campi si chiudono insieme ai dati nuovi (di nuovo in transizione dopo l'await): niente ritorno al valore vecchio.
      else start(() => setEditing(false));
    });
  }
  const cls = "h-8 w-full max-w-64 rounded-control border border-border bg-surface px-2 text-right text-sm focus:border-foreground/30 focus:outline-none focus:ring-4 focus:ring-foreground/5";
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && type !== "select") { e.preventDefault(); save(); }
    if (e.key === "Escape") { done.current = true; setEditing(false); }
  };

  return (
    <div className="flex items-center justify-between gap-4 border-b border-border py-2 text-sm last:border-0">
      <dt className="flex items-center gap-2 text-muted">{label}{extra}</dt>
      <dd className="min-w-0 text-right font-medium">
        {editing ? (
          <>
            {type === "combo" && !creating ? (
              <select autoFocus className={cls} value={draft} disabled={pending} onKeyDown={keys} onBlur={() => save()}
                onChange={(e) => { if (e.target.value === NEW) { setDraft(""); setCreating(true); } else { setDraft(e.target.value); save(e.target.value); } }}>
                <option value="">—</option>
                {options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                <option value={NEW}>{t.sales.newType}</option>
              </select>
            ) : type === "select" ? (
              <select autoFocus className={cls} value={draft} disabled={pending} onChange={(e) => setDraft(e.target.value)} onBlur={() => save()} onKeyDown={keys}>
                {options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            ) : type === "date" ? (
              // Si salva quando il fuoco lascia il campo (calendario compreso) o con Invio.
              <span onKeyDown={keys} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) save(); }}>
                <DateInput autoFocus value={draft} onChange={setDraft} disabled={pending} className="h-8 w-40 text-sm" aria-label={label} />
              </span>
            ) : (
              <input autoFocus className={cls} type={type === "combo" ? "text" : type} inputMode={inputMode} placeholder={placeholder} value={draft} disabled={pending}
                onChange={(e) => setDraft(e.target.value)} onBlur={() => save()} onKeyDown={keys} />
            )}
            {error && <span role="alert" className="mt-1 block text-xs font-normal text-brand">{error}</span>}
          </>
        ) : (
          <button type="button" onClick={open} disabled={pending} title={t.common.edit}
            className="-mr-2 rounded-control px-2 py-1 text-right transition-colors hover:bg-hover">{optimistic ?? (display || <span className="text-muted">—</span>)}</button>
        )}
      </dd>
    </div>
  );
}
