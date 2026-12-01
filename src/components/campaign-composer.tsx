"use client";
import { useStickyForm } from "@/components/sticky-form";
import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { Button, Card, Field, Input, Textarea } from "@/components/ui";
import { sendCampaign } from "@/lib/actions/marketing";
import { toCsv } from "@/lib/csv";
import type { ActionState } from "@/lib/actions/shared";

const TEMPLATES = {
  "Offerta": { subject: "Un'offerta per te da TechnoSim25", body: "Ciao {nome},\n\nquesta settimana abbiamo un'offerta pensata per te:\n\n[descrivi l'offerta]\n\nPrenota rispondendo a questa email.\n\nTechnoSim25" },
  "Compleanno": { subject: "Tanti auguri {nome}!", body: "Ciao {nome},\n\ntanti auguri da tutto il team di TechnoSim25! Per festeggiare ti aspettiamo con [regalo / sconto].\n\nA presto in pista!" },
  "Torna a trovarci": { subject: "Ci manchi in pista, {nome}", body: "Ciao {nome},\n\nè un po' che non ti vediamo. Torna a girare: [proposta].\n\nTechnoSim25" },
};

export interface Recipient { name: string; email: string; phone: string | null }

/**
 * Scrive e invia. `recipients` sono quelli del filtro con email e consenso: l'invio dal gestionale richiede il servizio email,
 * altrimenti si copiano gli indirizzi (o il CSV) nel programma di posta.
 */
export function CampaignComposer({ filters, recipients, canSend, initial }: {
  filters: { audience: string; tag?: string; q?: string }; recipients: Recipient[]; canSend: boolean; initial?: { subject: string; body: string };
}) {
  const [state, action] = useActionState(sendCampaign, null as ActionState | null);
  const sticky = useStickyForm();
  const [subject, setSubject] = useState(initial?.subject ?? "");
  const [body, setBody] = useState(initial?.body ?? "");
  const [copied, setCopied] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const emails = [...new Set(recipients.map((r) => r.email))];

  function download() {
    const csv = toCsv(["Nome", "Email", "Telefono"], recipients.map((r) => [r.name, r.email, r.phone]));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = "destinatari.csv"; a.click(); URL.revokeObjectURL(a.href);
  }
  return (
    <Card className="p-5">
      <h2 className="mb-3 text-sm font-semibold">Email a {emails.length} destinatari</h2>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {Object.entries(TEMPLATES).map(([name, tpl]) => <Button key={name} type="button" size="sm" variant="secondary" onClick={() => { setSubject(tpl.subject); setBody(tpl.body); }}>{name}</Button>)}
      </div>
      <form {...sticky} action={action} className="space-y-3">
        {Object.entries(filters).map(([k, v]) => v ? <input key={k} type="hidden" name={k} value={v} /> : null)}
        <Field label="Oggetto" error={state?.fieldErrors?.subject}><Input name="subject" value={subject} onChange={(e) => setSubject(e.target.value)} required /></Field>
        <Field label="Testo ({nome} diventa il nome di chi riceve)" error={state?.fieldErrors?.body}><Textarea name="body" rows={9} value={body} onChange={(e) => setBody(e.target.value)} required /></Field>
        {canSend ? (
          <>
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="confirm" value="1" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand" />Confermo l&apos;invio a {emails.length} destinatari.</label>
            <div className="flex flex-wrap justify-end gap-2">
              <SendButtons ready={confirmed && emails.length > 0} />
            </div>
          </>
        ) : (
          <>
            <p className="text-xs text-muted">L&apos;invio diretto non è ancora configurato (vedi docs/SETUP.md). Intanto copia i destinatari nel campo <strong>CCN</strong> del tuo programma di posta.</p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="secondary" disabled={!recipients.length} onClick={download}>Scarica CSV</Button>
              <Button type="button" variant="secondary" disabled={!body} onClick={() => navigator.clipboard.writeText(body)}>Copia testo</Button>
              <Button type="button" disabled={!emails.length} onClick={async () => { await navigator.clipboard.writeText(emails.join(", ")); setCopied(true); }}>{copied ? "Indirizzi copiati ✓" : "Copia indirizzi"}</Button>
            </div>
          </>
        )}
        {state?.error && <p role="alert" className="text-sm text-brand">{state.error}</p>}
        {state?.ok && state.warning && <p role="status" className="text-sm text-success">{state.warning}</p>}
      </form>
      {canSend && <p className="mt-3 text-right text-xs text-muted">Ogni email contiene il link per non riceverne più.</p>}
    </Card>
  );
}

/** Disattivati durante l'invio: niente doppie spedizioni. */
function SendButtons({ ready }: { ready: boolean }) {
  const { pending } = useFormStatus();
  return (
    <>
      <Button type="submit" name="intent" value="test" variant="secondary" disabled={pending}>Invia una prova a me</Button>
      <Button type="submit" name="intent" value="send" disabled={pending || !ready}>{pending ? "Invio in corso…" : "Invia"}</Button>
    </>
  );
}
