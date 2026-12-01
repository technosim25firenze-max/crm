"use client";
import { useEffect, useRef, useState } from "react";
import { Calendar } from "lucide-react";
import { Input } from "@/components/ui";
import { euroToIso, isoToEuro, parseTime, typeDate } from "@/lib/date-input";
import { cn } from "@/lib/utils";

type Props = Omit<React.ComponentProps<"input">, "value" | "defaultValue" | "onChange" | "type" | "min" | "max"> & {
  /** Sempre in formato ISO (AAAA-MM-GG); a schermo è gg/mm/aaaa. */
  value?: string; defaultValue?: string; onChange?: (iso: string) => void; min?: string; max?: string;
};

/**
 * Campo data europeo (il campo nativo segue la lingua del browser). Si scrive gg/mm/aaaa o si sceglie dal calendario.
 * Con `name` invia la data ISO; un testo non valido blocca l'invio con un avviso.
 */
export function DateInput({ name, value, defaultValue = "", onChange, min, max, className, required, ...props }: Props) {
  const [iso, setIso] = useState(value ?? defaultValue);
  const [text, setText] = useState(isoToEuro(value ?? defaultValue));
  const [seen, setSeen] = useState(value);
  if (value !== undefined && value !== seen) {
    setSeen(value);
    // Valore cambiato da fuori (es. "Domani"): si aggiorna il testo, senza toccare ciò che si sta scrivendo.
    if (value !== iso) { setIso(value); setText(isoToEuro(value)); }
  }
  const input = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);

  const problem = text && !iso ? "Data non valida: usa gg/mm/aaaa" : iso && min && iso < min ? `Dal ${isoToEuro(min)} in poi` : iso && max && iso > max ? `Non oltre il ${isoToEuro(max)}` : "";
  useEffect(() => { input.current?.setCustomValidity(problem); }, [problem]);
  // Modulo svuotato dopo il salvataggio: si torna al valore iniziale.
  useEffect(() => {
    const form = input.current?.form;
    if (!form || value !== undefined) return;
    const reset = (e: Event) => setTimeout(() => { if (!e.defaultPrevented) { setIso(defaultValue); setText(isoToEuro(defaultValue)); } });
    form.addEventListener("reset", reset);
    return () => form.removeEventListener("reset", reset);
  }, [value, defaultValue]);

  const set = (nextText: string, nextIso: string) => { setText(nextText); setIso(nextIso); onChange?.(nextIso); };
  return (
    <span className={cn("relative inline-flex w-full items-center", className?.split(" ").filter((c) => /^(w-|max-w-|min-w-)/.test(c)))}>
      <Input {...props} ref={input} inputMode="numeric" placeholder="gg/mm/aaaa" autoComplete="off" required={required} value={text} className={cn(className, "w-full pr-9 tabular-nums")}
        onChange={(e) => { const next = typeDate(e.target.value, text); set(next, euroToIso(next) ?? ""); }}
        onBlur={(e) => { if (iso) setText(isoToEuro(iso)); props.onBlur?.(e); }} />
      {name && <input type="hidden" name={name} value={iso} />}
      <button type="button" aria-label="Apri il calendario" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => picker.current?.showPicker()}
        className="absolute right-1.5 rounded-md p-1.5 text-muted hover:bg-hover hover:text-foreground"><Calendar size={15} aria-hidden="true" /></button>
      <input ref={picker} type="date" aria-hidden="true" tabIndex={-1} value={iso} min={min} max={max} onChange={(e) => set(isoToEuro(e.target.value), e.target.value)}
        className="pointer-events-none absolute bottom-0 right-0 h-0 w-0 opacity-0" />
    </span>
  );
}

/** Data e ora (24 ore) in due campi; invia "AAAA-MM-GGTHH:MM" come il campo nativo. */
export function DateTimeInput({ name, defaultValue = "", required, autoFocus }: { name: string; defaultValue?: string; required?: boolean; autoFocus?: boolean }) {
  const [date, setDate] = useState(defaultValue.slice(0, 10));
  const [time, setTime] = useState(defaultValue.slice(11, 16));
  const hours = useRef<HTMLInputElement>(null);
  const parsed = parseTime(time);
  useEffect(() => { hours.current?.setCustomValidity(time && !parsed ? "Orario non valido: usa hh:mm" : ""); }, [time, parsed]);
  return (
    <span className="flex gap-2">
      <DateInput value={date} onChange={setDate} required={required} autoFocus={autoFocus} aria-label="Data" />
      <Input ref={hours} aria-label="Ora" inputMode="numeric" placeholder="hh:mm" value={time} onChange={(e) => setTime(e.target.value)} onBlur={() => { if (parsed) setTime(parsed); }} required={required} className="w-24 shrink-0 tabular-nums" />
      <input type="hidden" name={name} value={date ? `${date}T${parsed ?? (time || "12:00")}` : ""} />
    </span>
  );
}
