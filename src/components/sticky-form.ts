"use client";
import { useEffect, useRef, type FormEvent } from "react";
import type { ActionState } from "@/lib/actions/shared";

/**
 * React 19 svuota il modulo dopo ogni invio, anche quando il server risponde con un errore: qui l'azzeramento è bloccato,
 * così ciò che è stato scritto resta. Con `clearOnOk` il modulo si svuota solo dopo un salvataggio riuscito.
 * Uso: `<form {...useStickyForm()} action={...}>`.
 */
export function useStickyForm(state?: ActionState | null, clearOnOk = false) {
  const ref = useRef<HTMLFormElement>(null);
  const allowed = useRef(false);
  useEffect(() => {
    if (!clearOnOk || !state?.ok) return;
    allowed.current = true;
    ref.current?.reset();
    allowed.current = false;
  }, [state, clearOnOk]);
  return { ref, onReset: (e: FormEvent) => { if (!allowed.current) e.preventDefault(); } };
}
