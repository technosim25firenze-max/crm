import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { validUnsubscribe } from "@/lib/email";

const page = (body: string, status = 200) => new Response(
  `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TechnoSim25</title></head><body style="font-family:system-ui,sans-serif;max-width:28rem;margin:4rem auto;padding:0 1rem;line-height:1.5">${body}</body></html>`,
  { status, headers: { "Content-Type": "text/html; charset=utf-8" } });

function params(request: Request) {
  const sp = new URL(request.url).searchParams;
  const c = sp.get("c") ?? "", s = sp.get("s") ?? "";
  return z.string().uuid().safeParse(c).success && validUnsubscribe(c, s) ? { c, s } : null;
}

/** La conferma passa da un pulsante: i controlli automatici delle caselle email aprono i link da soli. */
export async function GET(request: Request) {
  if (!params(request)) return page("<p>Link non valido.</p>", 400);
  return page(`<h1>Non ricevere più offerte</h1><p>Confermi di non voler più ricevere le nostre offerte?</p><form method="post"><button style="padding:.6rem 1.2rem;font:inherit">Conferma</button></form>`);
}

export async function POST(request: Request) {
  const p = params(request);
  const admin = createAdminClient();
  if (!p) return page("<p>Link non valido.</p>", 400);
  if (!admin) return page("<p>Servizio non disponibile: rispondi all'email per disiscriverti.</p>", 503);
  const { error } = await admin.from("marketing_consents").insert((["email", "whatsapp"] as const).map((channel) => ({ contact_id: p.c, channel, status: "withdrawn", evidence: "Link di disiscrizione nell'email" })));
  return error ? page("<p>Qualcosa non ha funzionato. Riprova più tardi.</p>", 500) : page("<h1>Fatto</h1><p>Non riceverai più le nostre offerte.</p>");
}
