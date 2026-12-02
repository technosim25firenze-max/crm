"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { findContacts } from "@/lib/search-data";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getProfile } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { CONTACT_STAGES } from "@/lib/staleness";
import { t } from "@/lib/i18n/it";
import { romeDayKey, romeLocalToUtc } from "@/lib/format";
import { dateField, euroField, grossCents, intField, uuid, vatRateOf } from "./fields";
import { leadVat } from "@/lib/money";
import { resolveContact } from "./contact-link";
import { resolveCompany } from "./company-link";
import { PIPELINE_KIND, TOUCH_KINDS, parseKind, type OppKind } from "@/lib/pipelines";
import { normalizeSource } from "@/lib/sources";
import { CHANNEL_KEYS, sourceForChannel } from "@/lib/channels";
import { errorState, logActivity, logLater, parseForm, type ActionState } from "./shared";

const text = (n = 200) => z.string().max(n, t.validation.tooLong).optional();

const METHODS = ["cash", "card_pos", "bank_transfer", "gift_card", "other"] as const;

const oppSchema = z.object({
  name: z.string().max(200, t.validation.tooLong).optional(),
  contact_id: uuid, company_id: uuid,
  expected_value: euroField, expected_value_vat: euroField, attendees: intField(1, 100000),
  event_date: dateField, event_type: text(100),
  source: z.enum(t.sourceOptions).optional(),
  stage_id: uuid, kind: z.enum(["event", "individual"]).default("event"),
  channel: z.enum(CHANNEL_KEYS).optional(), location: text(200),
  catering_mode: z.enum(["none", "included", "separate"]).default("none"), catering: euroField,
});

/** Titolo lasciato vuoto: azienda, altrimenti referente, altrimenti tipo di evento. */
async function autoName(supabase: Awaited<ReturnType<typeof createClient>>, d: z.output<typeof oppSchema>): Promise<string> {
  if (d.name) return d.name;
  if (d.company_id) { const { data } = await supabase.from("companies").select("name").eq("id", d.company_id).maybeSingle(); if (data?.name) return data.name; }
  if (d.contact_id) { const { data } = await supabase.from("contacts").select("display_name").eq("id", d.contact_id).maybeSingle(); if (data?.display_name) return data.display_name; }
  return d.event_type || "Nuovo lead";
}

function toRow(d: z.output<typeof oppSchema> & { name: string }) {
  return {
    name: d.name, kind: d.kind, contact_id: d.contact_id ?? null, company_id: d.company_id ?? null,
    expected_value_cents: grossCents(d.expected_value, d.expected_value_vat) ?? null,
    vat_cents: d.expected_value === undefined ? null : d.expected_value_vat ?? 0, attendees: d.attendees ?? null,
    event_date: d.event_date ?? null, event_type: d.event_type ?? null,
    channel: d.channel ?? null, location: d.location ?? null,
    catering_mode: d.catering_mode, catering_cents: d.catering_mode === "none" ? null : d.catering ?? null,
    ...(d.source ? { source: d.source } : {}), // assente (creazione): resta quella del contatto
  };
}

export async function createOpportunity(_: ActionState | null, fd: FormData): Promise<ActionState> {
  const parsed = parseForm(oppSchema, fd);
  if (parsed.fieldErrors) return { fieldErrors: parsed.fieldErrors };
  const supabase = await createClient();
  const [contact, company, { data: pipe }] = await Promise.all([
    resolveContact(supabase, fd), resolveCompany(supabase, fd),
    supabase.from("pipelines").select("id,pipeline_stages(id,kind,position)").eq("kind", PIPELINE_KIND[parsed.data.kind]).single(),
  ]);
  if (contact.fieldErrors) return { fieldErrors: contact.fieldErrors };
  if (contact.id) parsed.data.contact_id = contact.id;
  if (company.error) return errorState(company.error);
  if (company.id) parsed.data.company_id = company.id;
  if (!pipe) return errorState();
  const stages = [...((pipe.pipeline_stages ?? []) as { id: string; kind: string; position: number }[])].sort((a, b) => a.position - b.position);
  const first = parsed.data.stage_id ? stages.find((s) => s.id === parsed.data.stage_id) : stages.find((s) => s.kind === "open");
  if (!first) return errorState();
  const { contact_id, company_id } = parsed.data;
  // Origine scelta nel modulo, altrimenti quella del contatto. Un contatto appena creato la eredita.
  const chosen = parsed.data.source ?? sourceForChannel(parsed.data.channel);
  const [contactSource, name] = await Promise.all([
    !chosen && contact_id ? supabase.from("contacts").select("source").eq("id", contact_id).single().then((r) => r.data?.source as string | undefined) : undefined,
    autoName(supabase, parsed.data),
    chosen && contact.id && !contact.reused && !fd.get("contact_id") ? supabase.from("contacts").update({ source: chosen }).eq("id", contact.id) : null,
    // Azienda e referente scelti insieme restano collegati (il collegamento già esistente non è un errore).
    company_id && contact_id ? supabase.from("company_contacts").upsert({ company_id, contact_id }, { onConflict: "company_id,contact_id", ignoreDuplicates: true }) : null,
  ]);
  const source = chosen ?? normalizeSource(contactSource);
  const { data, error } = await supabase.from("opportunities")
    .insert({
      ...toRow({ ...parsed.data, name }), pipeline_id: pipe.id, stage_id: first.id, source,
      // Creata direttamente in "Prenotato": il valore indicato è quello concordato. In "Non interessato": motivo generico.
      ...(first.kind === "won" && parsed.data.expected_value != null ? { agreed_value_cents: grossCents(parsed.data.expected_value, parsed.data.expected_value_vat) } : {}),
      ...(first.kind === "lost" ? { lost_reason: t.sales.lostReasons[t.sales.lostReasons.length - 1] } : {}),
    }).select("id").single();
  if (error || !data) return errorState();
  logLater(supabase, { opportunity_id: data.id, type: "created", summary: "Lead creato" });
  revalidatePath("/sales");
  return { ok: true, id: data.id };
}

/** Durata in ore ("2", "2,5") → minuti. */
const hoursField = z.string().optional().transform((v, ctx) => {
  if (v === undefined) return undefined;
  const h = Number(v.replace(",", "."));
  const m = Math.round(h * 60);
  if (!Number.isFinite(h) || m < 1 || m > 10080) { ctx.addIssue({ code: "custom", message: t.validation.number }); return z.NEVER; }
  return m;
});
/** Cambia il tipo (Eventi ↔ Individui): la scheda passa all'altra pipeline, nella fase con lo stesso nome. */
async function moveToKind(supabase: Awaited<ReturnType<typeof createClient>>, id: string, kind: OppKind): Promise<ActionState> {
  const { data: cur } = await supabase.from("opportunities").select("kind,stage_id,pipeline_stages(name,kind)").eq("id", id).single();
  if (!cur) return errorState();
  if (cur.kind === kind) return { ok: true };
  const { data: pipe } = await supabase.from("pipelines").select("id").eq("kind", PIPELINE_KIND[kind]).single();
  if (!pipe) return errorState();
  const from = cur.pipeline_stages as unknown as { name: string; kind: string } | null;
  const { data: stages } = await supabase.from("pipeline_stages").select("id,name,kind,position").eq("pipeline_id", pipe.id).order("position");
  const target = stages?.find((s) => s.name === from?.name) ?? stages?.find((s) => s.kind === (from?.kind ?? "open"));
  if (!target) return errorState();
  const { error } = await supabase.from("opportunities").update({ kind, pipeline_id: pipe.id, stage_id: target.id }).eq("id", id);
  if (error) return errorState();
  await logActivity(supabase, { opportunity_id: id, type: "updated", summary: `Tipo: ${kind === "individual" ? "Individui" : "Eventi"}` });
  revalidatePath(`/sales/${id}`); revalidatePath("/sales");
  return { ok: true };
}

const FIELD_SCHEMAS = {
  expected_value: euroField, event_type: text(100), event_date: dateField, attendees: intField(1, 100000), duration: hoursField,
  source: z.enum(t.sourceOptions).optional(),
  kind: z.enum(["event", "individual"]).optional(),
  vat: euroField,
  channel: z.enum(CHANNEL_KEYS).optional(), location: text(200),
  catering_mode: z.enum(["none", "included", "separate"]).optional(), catering: euroField,
  marketing_fee: z.enum(["yes", "no"]).optional(),
} as const;
export type OppField = keyof typeof FIELD_SCHEMAS;

/** Modifica di un singolo campo dalla scheda (clic → modifica → fuori = salva). Valore vuoto = campo svuotato. */
export async function updateOpportunityField(id: string, field: OppField, raw: string): Promise<ActionState> {
  const schema = FIELD_SCHEMAS[field];
  if (!schema) return errorState();
  const parsed = schema.safeParse(raw.trim() === "" ? undefined : raw.trim());
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? t.validation.required };
  const v = parsed.data ?? null;
  const supabase = await createClient();
  const row: Record<string, unknown> = {};
  if (field === "expected_value" || field === "vat") {
    // Valore = totale IVA inclusa; l'IVA è il 22% del valore finché non viene scritta a mano (vedi leadVat).
    const { data: cur } = await supabase.from("opportunities").select("agreed_value_cents,expected_value_cents,vat_cents").eq("id", id).single();
    const grossNow = cur?.agreed_value_cents ?? cur?.expected_value_cents ?? null;
    const vatNow = cur?.vat_cents ?? 0;
    let gross: number | null, vat: number | null;
    if (field === "expected_value") {
      gross = v as number | null;
      vat = gross == null ? null : leadVat(gross, { gross: grossNow, vat: vatNow });
    } else {
      if (grossNow == null) return { error: t.money.needValue };
      gross = grossNow; vat = (v as number | null) ?? 0;
      if (vat > grossNow) return { error: t.validation.amount };
    }
    row.expected_value_cents = gross; row.vat_cents = vat;
    if (cur?.agreed_value_cents != null && gross != null) row.agreed_value_cents = gross;
  } else if (field === "kind") return moveToKind(supabase, id, parseKind(v));
  else if (field === "duration") row.duration_minutes = v;
  else if (field === "source") row.source = v ?? "unknown";
  else if (field === "catering_mode") { row.catering_mode = v ?? "none"; if (!v || v === "none") row.catering_cents = null; }
  else if (field === "catering") row.catering_cents = v;
  else if (field === "marketing_fee") row.marketing_fee = v === null ? null : v === "yes";
  else row[field] = v;
  const { error } = await supabase.from("opportunities").update(row).eq("id", id);
  if (error) return errorState();
  revalidatePath(`/sales/${id}`); revalidatePath("/sales");
  return { ok: true };
}

export async function updateOpportunity(id: string, _: ActionState | null, fd: FormData): Promise<ActionState> {
  const parsed = parseForm(oppSchema, fd);
  if (parsed.fieldErrors) return { fieldErrors: parsed.fieldErrors };
  const supabase = await createClient();
  const company = await resolveCompany(supabase, fd);
  if (company.error) return errorState(company.error);
  if (company.id) parsed.data.company_id = company.id;
  const row: Record<string, unknown> = toRow({ ...parsed.data, name: await autoName(supabase, parsed.data) });
  // Un solo "Valore": su una trattativa già chiusa aggiorna anche il valore concordato, che alimenta il residuo da incassare.
  const { data: cur } = await supabase.from("opportunities").select("agreed_value_cents").eq("id", id).single();
  if (cur?.agreed_value_cents != null && parsed.data.expected_value != null) row.agreed_value_cents = row.expected_value_cents;
  delete row.kind; // il tipo si cambia con lo spostamento di pipeline, più sotto
  const { error } = await supabase.from("opportunities").update(row).eq("id", id);
  if (error) return errorState();
  const moved = await moveToKind(supabase, id, parsed.data.kind);
  if (!moved.ok) return moved;
  await logActivity(supabase, { opportunity_id: id, type: "updated", summary: "Dati della trattativa aggiornati" });
  revalidatePath(`/sales/${id}`); revalidatePath("/sales");
  return { ok: true };
}

/** Sposta una trattativa di fase. Per una fase "persa" il motivo è obbligatorio. Ogni passaggio è registrato dal trigger del database. */
export async function moveOpportunity(id: string, stageId: string, lostReason?: string): Promise<ActionState> {
  const supabase = await createClient();
  const [{ data: stage }, { data: before }] = await Promise.all([
    supabase.from("pipeline_stages").select("id,name,kind").eq("id", stageId).single(),
    supabase.from("opportunities").select("stage_id,contact_id,agreed_value_cents,expected_value_cents,pipeline_stages(name)").eq("id", id).single(),
  ]);
  if (!stage) return errorState();
  const reason = lostReason?.trim().slice(0, 200);
  if (stage.kind === "lost" && !reason) return { error: t.sales.lostTitle };
  const patch: Record<string, unknown> = { stage_id: stageId };
  if (stage.kind === "lost") patch.lost_reason = reason;
  // Spostamento diretto in "Prenotato": il valore già indicato diventa il valore concordato.
  if (stage.kind === "won" && before?.agreed_value_cents == null && before?.expected_value_cents != null) patch.agreed_value_cents = before.expected_value_cents;
  const contacted = CONTACT_STAGES.includes(stage.name) && before?.stage_id !== stageId ? new Date().toISOString() : null;
  if (contacted) patch.last_contact_at = contacted;
  const { error } = await supabase.from("opportunities").update(patch).eq("id", id);
  if (error) return errorState(/pipeline/i.test(error.message) ? t.common.genericError : undefined);
  const from = (before?.pipeline_stages as unknown as { name: string } | null)?.name;
  await logActivity(supabase, { opportunity_id: id, type: "stage", summary: `Fase: ${from ?? "—"} → ${stage.name}` });
  if (contacted && before?.contact_id) await supabase.from("contacts").update({ last_contact_at: contacted }).eq("id", before.contact_id);
  revalidatePath("/sales"); revalidatePath(`/sales/${id}`); revalidatePath("/contacts", "layout"); revalidatePath("/dashboard");
  return { ok: true };
}

const closeSchema = z.object({
  total: euroField.refine((v) => v !== undefined, { message: t.validation.required }), total_vat: euroField,
  collected: euroField, collected_vat: euroField, paid_on: dateField, method: z.enum(METHODS).default("bank_transfer"),
});

/**
 * Chiude una scheda come vinta: fissa il valore totale e, se indicato, registra il primo incasso con la sua data.
 * Gli incassi successivi si aggiungono dalla scheda (tab Pagamenti). Solo owner/admin registrano incassi.
 */
export async function closeOpportunity(id: string, stageId: string, fd: FormData): Promise<ActionState & { totalCents?: number; vatCents?: number; collectedCents?: number }> {
  const parsed = parseForm(closeSchema, fd);
  if (parsed.fieldErrors) return { fieldErrors: parsed.fieldErrors };
  const d = parsed.data;
  const me = await getProfile();
  const supabase = await createClient();
  const { data: stage } = await supabase.from("pipeline_stages").select("name,kind").eq("id", stageId).single();
  if (!stage || stage.kind !== "won") return errorState();
  const totalGross = grossCents(d.total, d.total_vat) ?? 0;
  const collected = grossCents(d.collected ?? 0, d.collected_vat) ?? 0;
  if (collected > 0 && !can(me.role, "payments.record")) return errorState(t.common.notAllowed);
  const paidAt = d.paid_on ? romeLocalToUtc(`${d.paid_on}T12:00`) : new Date();
  if (!paidAt) return { fieldErrors: { paid_on: t.validation.date } };

  const { data: before } = await supabase.from("opportunities").select("contact_id,company_id,pipeline_stages(name)").eq("id", id).single();
  if (!before) return errorState();
  const { error } = await supabase.from("opportunities").update({ stage_id: stageId, agreed_value_cents: totalGross, vat_cents: d.total_vat ?? 0 }).eq("id", id);
  if (error) return errorState();
  const from = (before.pipeline_stages as unknown as { name: string } | null)?.name;
  await logActivity(supabase, { opportunity_id: id, type: "stage", summary: `Fase: ${from ?? "—"} → ${stage.name}` });
  if (collected > 0) {
    const { error: payError } = await supabase.from("payments").insert({
      kind: "payment", amount_cents: collected, method: d.method, paid_at: paidAt.toISOString(), vat_rate: vatRateOf(d.collected ?? 0, d.collected_vat),
      contact_id: before.contact_id, company_id: before.company_id, opportunity_id: id, recorded_by: me.id, reference: "Chiusura",
    });
    if (payError) return { error: t.sales.closePaymentFailed };
    await logActivity(supabase, { opportunity_id: id, type: "payment", summary: "Pagamento registrato" });
  }
  revalidatePath("/sales"); revalidatePath(`/sales/${id}`); revalidatePath("/finance"); revalidatePath("/dashboard");
  return { ok: true, totalCents: totalGross, vatCents: d.total_vat ?? 0, collectedCents: collected };
}

export async function moveOpportunityForm(id: string, fd: FormData) {
  await moveOpportunity(id, String(fd.get("stage_id") ?? ""), String(fd.get("lost_reason") ?? ""));
}

export async function deleteOpportunity(id: string) {
  const me = await getProfile();
  if (!can(me.role, "contacts.archive")) return;
  const supabase = await createClient();
  await supabase.from("opportunities").delete().eq("id", id);
  revalidatePath("/sales");
  redirect("/sales");
}

/** Duplica un evento (dati, non note né pagamenti): la copia parte nella stessa fase se aperta, altrimenti in "Da contattare". */
export async function duplicateOpportunity(id: string) {
  const supabase = await createClient();
  const { data: o } = await supabase.from("opportunities")
    .select("pipeline_id,stage_id,kind,name,contact_id,company_id,owner_id,source,channel,location,catering_mode,catering_cents,marketing_fee,event_type,event_date,attendees,duration_minutes,expected_value_cents,agreed_value_cents,vat_cents,pipeline_stages(kind)").eq("id", id).single();
  if (!o) return;
  let stage = o.stage_id;
  if ((o.pipeline_stages as unknown as { kind: string } | null)?.kind !== "open") {
    const { data: first } = await supabase.from("pipeline_stages").select("id").eq("pipeline_id", o.pipeline_id).eq("kind", "open").order("position").limit(1).single();
    if (!first) return;
    stage = first.id;
  }
  const { data: copy } = await supabase.from("opportunities").insert({
    pipeline_id: o.pipeline_id, stage_id: stage, name: o.name, contact_id: o.contact_id, company_id: o.company_id, owner_id: o.owner_id, source: normalizeSource(o.source),
    channel: o.channel, location: o.location, catering_mode: o.catering_mode, catering_cents: o.catering_cents, marketing_fee: o.marketing_fee,
    kind: o.kind, event_type: o.event_type, event_date: o.event_date, attendees: o.attendees, duration_minutes: o.duration_minutes,
    expected_value_cents: o.agreed_value_cents ?? o.expected_value_cents, vat_cents: o.vat_cents,
  }).select("id").single();
  if (copy) await logActivity(supabase, { opportunity_id: copy.id, type: "created", summary: "Duplicato da un altro evento" });
  revalidatePath("/sales");
}

/** Menu del modulo lead (tipi di evento già usati e fasi per tipo), in una sola richiesta. */
export async function listLeadOptions(): Promise<{ types: string[]; stages: Record<OppKind, { id: string; name: string }[]> }> {
  const supabase = await createClient();
  const [{ data: used }, { data: pipes }] = await Promise.all([
    supabase.from("opportunities").select("event_type").not("event_type", "is", null).limit(1000),
    supabase.from("pipelines").select("kind,pipeline_stages(id,name,position)"),
  ]);
  const stagesOf = (kind: OppKind) => [...((pipes?.find((p) => p.kind === PIPELINE_KIND[kind])?.pipeline_stages ?? []) as { id: string; name: string; position: number }[])]
    .sort((a, b) => a.position - b.position).map(({ id, name }) => ({ id, name }));
  return {
    types: [...new Set((used ?? []).map((x) => x.event_type as string))].sort((a, b) => a.localeCompare(b)),
    stages: { event: stagesOf("event"), individual: stagesOf("individual") },
  };
}

/** Ricerca contatti per i selettori (nome, email, telefono). */
export async function searchContacts(q: string): Promise<{ id: string; name: string; sub: string }[]> {
  const found = await findContacts(await createClient(), q);
  // Senza testo restituisce l'elenco in ordine alfabetico, così il menu non è mai vuoto.
  return found.slice(0, q.trim() ? 20 : 50).map((c) => ({ id: c.id, name: c.display_name ?? t.contacts.noName, sub: [c.email, c.phone].filter(Boolean).join(" · ") }));
}

// ---------------------------------------------------------------- contatti dalla scheda del lead
const touchSchema = z.object({
  kind: z.enum(TOUCH_KINDS), body: z.string().max(5000, t.validation.tooLong).optional(), date: dateField, follow_up: dateField,
});

/** Registra cosa è successo (nota con tipo e data) e, se richiesto, programma il ricontatto. */
export async function logTouch(opportunityId: string, _: ActionState | null, fd: FormData): Promise<ActionState> {
  const parsed = parseForm(touchSchema, fd);
  if (parsed.fieldErrors) return { fieldErrors: parsed.fieldErrors };
  const d = parsed.data;
  if (d.kind === "Nota" && !d.body) return { fieldErrors: { body: t.validation.required } };
  const me = await getProfile();
  const supabase = await createClient();
  // Data diversa da oggi: mezzogiorno di quel giorno (ora di Roma).
  const today = romeDayKey(new Date());
  if (d.date && d.date > today) return { fieldErrors: { date: t.validation.date } };
  const created_at = d.date && d.date !== today ? romeLocalToUtc(`${d.date}T12:00`)?.toISOString() : undefined;
  const body = d.kind === "Nota" ? d.body! : [d.kind, d.body].filter(Boolean).join(" — ");
  const { error } = await supabase.from("notes").insert({ opportunity_id: opportunityId, body, author_id: me.id, ...(created_at ? { created_at } : {}) });
  if (error) return errorState();
  if (d.follow_up) {
    const { error: taskError } = await supabase.from("tasks").insert({ opportunity_id: opportunityId, title: "Ricontattare", due_date: d.follow_up, assigned_to: me.id });
    if (taskError) return errorState("Contatto registrato, ma il ricontatto non è stato programmato.");
  }
  revalidatePath(`/sales/${opportunityId}`); revalidatePath("/sales"); revalidatePath("/dashboard");
  return { ok: true };
}

// ---------------------------------------------------------------- attività
const taskSchema = z.object({
  title: z.string().min(1, t.validation.required).max(200, t.validation.tooLong),
  due_date: dateField,
  priority: z.enum(["low", "normal", "high"]).default("normal"),
  assigned_to: uuid, contact_id: uuid, company_id: uuid, opportunity_id: uuid,
});

export async function createTask(revalidate: string, _: ActionState | null, fd: FormData): Promise<ActionState> {
  const parsed = parseForm(taskSchema, fd);
  if (parsed.fieldErrors) return { fieldErrors: parsed.fieldErrors };
  const me = await getProfile();
  const supabase = await createClient();
  const d = parsed.data;
  const { error } = await supabase.from("tasks").insert({
    title: d.title, due_date: d.due_date ?? null, priority: d.priority, assigned_to: d.assigned_to ?? me.id,
    contact_id: d.contact_id ?? null, company_id: d.company_id ?? null, opportunity_id: d.opportunity_id ?? null,
  });
  if (error) return errorState();
  revalidatePath(revalidate); revalidatePath("/sales"); revalidatePath("/dashboard");
  return { ok: true };
}

export async function updateTask(id: string, revalidate: string, _: ActionState | null, fd: FormData): Promise<ActionState> {
  const parsed = parseForm(taskSchema.pick({ title: true, due_date: true, assigned_to: true }), fd);
  if (parsed.fieldErrors) return { fieldErrors: parsed.fieldErrors };
  const supabase = await createClient();
  const d = parsed.data;
  const { error } = await supabase.from("tasks").update({ title: d.title, due_date: d.due_date ?? null, ...(d.assigned_to ? { assigned_to: d.assigned_to } : {}) }).eq("id", id);
  if (error) return errorState();
  revalidatePath(revalidate); revalidatePath("/sales"); revalidatePath("/dashboard");
  return { ok: true };
}

export async function toggleTask(id: string, done: boolean, revalidate: string) {
  const me = await getProfile();
  const supabase = await createClient();
  await supabase.from("tasks").update(done ? { done_at: new Date().toISOString(), done_by: me.id } : { done_at: null, done_by: null }).eq("id", id);
  revalidatePath(revalidate); revalidatePath("/dashboard"); revalidatePath("/sales");
}

export async function deleteTask(id: string, revalidate: string) {
  const supabase = await createClient();
  await supabase.from("tasks").delete().eq("id", id);
  revalidatePath(revalidate); revalidatePath("/dashboard"); revalidatePath("/sales");
}
