"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getProfile } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { t } from "@/lib/i18n/it";
import { AUDIENCES, personalize, selectAudience, type AudienceKey } from "@/lib/audience";
import { loadPeopleForMarketing } from "@/lib/audience-data";
import { canSignUnsubscribe, emailConfigured, sendEmails, unsubscribeUrl } from "@/lib/email";
import { romeDayKey } from "@/lib/format";
import { errorState, parseForm, type ActionState } from "./shared";

const schema = z.object({
  subject: z.string().min(1, t.validation.required).max(200, t.validation.tooLong),
  body: z.string().min(1, t.validation.required).max(10000, t.validation.tooLong),
  audience: z.enum(Object.keys(AUDIENCES) as [AudienceKey, ...AudienceKey[]]),
  tag: z.string().max(40).optional(), q: z.string().max(80).optional(),
});

/** `intent=test` invia solo a chi sta scrivendo; altrimenti ai destinatari filtrati che hanno dato il consenso. */
export async function sendCampaign(_: ActionState | null, fd: FormData): Promise<ActionState> {
  const me = await getProfile();
  if (!can(me.role, "consents.record")) return errorState(t.common.notAllowed);
  const parsed = parseForm(schema, fd);
  if (parsed.fieldErrors) return { fieldErrors: parsed.fieldErrors };
  if (!emailConfigured() || !canSignUnsubscribe()) return errorState("Invio non configurato.");
  const d = parsed.data;
  if (fd.get("intent") === "test") {
    const first = me.full_name?.split(" ")[0];
    const r = await sendEmails([{ to: me.email, subject: `[Prova] ${personalize(d.subject, first)}`, text: personalize(d.body, first) }]);
    return r.sent ? { ok: true, warning: `Prova inviata a ${me.email}.` } : errorState(r.error);
  }
  if (!/^https:\/\//.test(process.env.NEXT_PUBLIC_SITE_URL ?? "")) return errorState("Imposta NEXT_PUBLIC_SITE_URL con l'indirizzo pubblico: serve per il link di disiscrizione.");
  if (fd.get("confirm") !== "1") return errorState("Spunta la conferma prima di inviare.");
  const supabase = await createClient();
  const people = selectAudience(await loadPeopleForMarketing(supabase), d, romeDayKey(new Date())).filter((p) => p.consent && p.email);
  // Un solo invio per indirizzo, anche se due schede condividono l'email.
  const unique = [...new Map(people.map((p) => [p.email!.toLowerCase(), p])).values()];
  if (!unique.length) return errorState("Nessun destinatario con email e consenso.");
  const r = await sendEmails(unique.map((p) => ({ to: p.email!, subject: personalize(d.subject, p.first_name), text: personalize(d.body, p.first_name), unsubscribe: unsubscribeUrl(p.id) })));
  await supabase.from("email_campaigns").insert({ subject: d.subject, body: d.body, audience: [AUDIENCES[d.audience], d.tag, d.q].filter(Boolean).join(" · "), recipients: r.sent, failed: r.failed });
  revalidatePath("/marketing");
  if (!r.sent) return errorState(r.error);
  return { ok: true, warning: `Inviate ${r.sent} email${r.failed ? `, ${r.failed} non riuscite (${r.error})` : ""}.` };
}
