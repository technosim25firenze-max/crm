import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/** Invio tramite Resend (RESEND_API_KEY + MARKETING_FROM). Senza configurazione l'app prepara solo i destinatari. */
export const emailConfigured = () => !!(process.env.RESEND_API_KEY && process.env.MARKETING_FROM);

const secret = () => process.env.UNSUBSCRIBE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const sign = (contactId: string) => createHmac("sha256", secret()).update(`unsubscribe:${contactId}`).digest("base64url");
export const canSignUnsubscribe = () => !!secret();

export function validUnsubscribe(contactId: string, signature: string): boolean {
  if (!secret()) return false;
  const a = Buffer.from(sign(contactId)), b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const unsubscribeUrl = (contactId: string) =>
  `${(process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "")}/api/unsubscribe?c=${contactId}&s=${sign(contactId)}`;

export interface Mail { to: string; subject: string; text: string; unsubscribe?: string }

/** Invia a blocchi di 100. Restituisce quante email sono state accettate e quante no. */
export async function sendEmails(mails: Mail[]): Promise<{ sent: number; failed: number; error?: string }> {
  let sent = 0, failed = 0, error: string | undefined;
  for (let i = 0; i < mails.length; i += 100) {
    const batch = mails.slice(i, i + 100);
    try {
      const res = await fetch("https://api.resend.com/emails/batch", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify(batch.map((m) => ({
          from: process.env.MARKETING_FROM, to: [m.to], subject: m.subject,
          text: m.unsubscribe ? `${m.text}\n\n—\nPer non ricevere più offerte: ${m.unsubscribe}` : m.text,
          ...(m.unsubscribe ? { headers: { "List-Unsubscribe": `<${m.unsubscribe}>` } } : {}),
        }))),
      });
      if (res.ok) sent += batch.length; else { failed += batch.length; error = `Resend ${res.status}: ${(await res.text()).slice(0, 200)}`; }
    } catch { failed += batch.length; error = "Servizio email non raggiungibile."; }
    if (i + 100 < mails.length) await new Promise((r) => setTimeout(r, 600)); // limite di richieste del servizio
  }
  return { sent, failed, error };
}
