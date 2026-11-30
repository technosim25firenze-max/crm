"use client";
import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { buttonClass } from "@/components/ui";

/** Gli appunti moderni richiedono https: in rete locale si usa il metodo classico. */
async function copy(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* si prova sotto */ }
  const area = document.createElement("textarea");
  area.value = text; area.style.position = "fixed"; area.style.opacity = "0";
  // Dentro una finestra modale il campo va aggiunto lì, altrimenti non può ricevere il focus.
  (document.activeElement?.parentElement ?? document.body).appendChild(area);
  area.select();
  const ok = document.execCommand("copy");
  area.remove();
  return ok;
}

/** Copia `text` negli appunti e lo conferma. `icon` sostituisce l'icona; senza `children` resta solo l'icona. */
export function CopyButton({ text, label, icon, children, compact = false }: { text: string; label: string; icon?: React.ReactNode; children?: React.ReactNode; compact?: boolean }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" draggable={false} aria-label={label} title={done ? "Copiato" : label}
      onClick={async () => { if (await copy(text)) { setDone(true); setTimeout(() => setDone(false), 1500); } }}
      className={compact ? "relative inline-flex h-8 w-8 items-center justify-center rounded-control border border-border bg-surface text-muted transition-colors hover:border-foreground/30 hover:text-foreground" : buttonClass("secondary", "sm", "relative max-w-full")}>
      {done ? <Check size={14} aria-hidden="true" className="shrink-0 text-success" /> : icon ?? <Copy size={14} aria-hidden="true" className="shrink-0" />}
      {!compact && <span className="truncate tabular-nums">{done ? "Copiato" : children}</span>}
      <span role="status" className="sr-only">{done ? "Copiato" : ""}</span>
    </button>
  );
}
