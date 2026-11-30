"use client";
import { useState } from "react";
import { Field, Input } from "@/components/ui";
import { autoVatCents, centsToField, DEFAULT_VAT_RATE, parseEuro, vatSplit } from "@/lib/money";
import { formatEuro } from "@/lib/format";
import { t } from "@/lib/i18n/it";

/**
 * Importo IVA inclusa + "di cui IVA", scorporata in automatico (`rate`%: 22 per gli eventi, 0 per gli individui).
 * Modificando l'IVA il campo si scollega dall'importo (vuoto = nessuna IVA); "Ripristina" torna al calcolo automatico.
 * Con `flat` (valore dei lead) l'IVA proposta è invece il `rate`% secco dell'importo scritto.
 * Invia `name` (netto) e `${name}_vat` (IVA), come si aspetta il server: la loro somma è l'importo scritto.
 * `net` e `vat` iniziali sono quelli salvati.
 */
export function MoneyVat({ name, label, net: initialNet = "", vat: initialVat, rate = DEFAULT_VAT_RATE, error, required, autoFocus, className, flat = false }: {
  name: string; label: string; net?: string; vat?: string; rate?: number; error?: string; required?: boolean; autoFocus?: boolean; className?: string; flat?: boolean;
}) {
  const autoVat = (cents: number) => (flat ? autoVatCents(cents, rate) : vatSplit(cents, rate).vat);
  const stored = parseEuro(initialNet);
  const [total, setTotal] = useState(stored == null ? "" : centsToField(stored + (parseEuro(initialVat) ?? 0)));
  // `custom` = IVA impostata a mano: non si ricalcola più da sola. Un'IVA salvata pari a quella automatica
  // (con un centesimo di tolleranza, per i valori inseriti in passato al netto) resta automatica.
  const [custom, setCustom] = useState<string | null>(() => {
    if (initialVat === undefined || stored == null) return null;
    const saved = parseEuro(initialVat) ?? 0;
    // Per i lead vale anche il vecchio scorporo: un'IVA calcolata così non è stata scritta a mano.
    const automatic = [autoVat(stored + saved), vatSplit(stored + saved, rate).vat].some((v) => Math.abs(saved - v) <= 1);
    return automatic ? null : initialVat;
  });
  const totalCents = parseEuro(total);
  const auto = totalCents != null ? centsToField(autoVat(totalCents)) : "";
  const vat = custom ?? auto;
  const vatCents = parseEuro(vat) ?? 0;
  const tooHigh = totalCents != null && vatCents > totalCents;
  // Un testo non valido (o un'IVA superiore al totale) arriva così com'è al server, che lo segnala.
  const net = totalCents == null || tooHigh ? total && (tooHigh ? "-" : total) : centsToField(totalCents - vatCents);
  return (
    <div className={className}>
      <div className="grid grid-cols-2 gap-3">
        <Field label={`${label} (${t.money.included})`} error={error}>
          <Input inputMode="decimal" placeholder="0,00" value={total} onChange={(e) => setTotal(e.target.value)} required={required} autoFocus={autoFocus} />
        </Field>
        <Field label={rate > 0 ? `${t.money.ofWhich} ${rate}%` : t.money.ofWhich}>
          <Input name={`${name}_vat`} inputMode="decimal" placeholder="0,00" value={vat} onChange={(e) => setCustom(e.target.value)} />
        </Field>
      </div>
      <input type="hidden" name={name} value={net} />
      <p className="mt-1.5 flex items-center justify-between gap-2 text-xs text-muted">
        <span>{totalCents != null && !tooHigh ? `${t.money.netLabel}: ${formatEuro(totalCents - vatCents)}` : " "}</span>
        {custom !== null && custom !== auto && <button type="button" onClick={() => setCustom(null)} className="underline hover:text-foreground">{t.money.restore}</button>}
      </p>
    </div>
  );
}
