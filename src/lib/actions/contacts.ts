"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getProfile } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { t } from "@/lib/i18n/it";
import { romeDayKey, romeLocalToUtc } from "@/lib/format";
import { dateField } from "./fields";
import { resolveCompany } from "./company-link";
import { errorState, findDuplicates, logActivity, logLater, parseForm, type ActionState } from "./shared";

const kinds = ["b2c", "b2b", "partner", "supplier"] as const;
const sources = Object.keys(t.sources) as [keyof typeof t.sources, ...(keyof typeof t.sources)[]];
const text = (max = 300) => z.string().max(max, t.validation.tooLong).optional();

const contactSchema = z.object({
  first_name: text(100),
  last_name: text(100),
  email: z.email(t.validation.email).max(200).optional(),
  phone: text(40),
  created_on: dateField,
  last_contact_on: dateField,
  kind: z.enum(kinds).default("b2c"),
  source: z.enum(sources).default("unknown"),
  birthday: dateField,
  note: text(5000),
  sim_preferences: text(1000),
  marketing: z.literal("on").optional(),
}).refine((v) => !!(v.first_name || v.last_name), { message: t.validation.nameRequired, path: ["first_name"] });

const UPDATE_KEYS = ["first_name", "last_name", "email", "phone", "kind", "source", "birthday", "sim_preferences"] as const;

async function writeConsent(supabase: Awaited<ReturnType<typeof createClient>>, contactId: string, granted: boolean, evidence: string) {
  const me = await getProfile();
  return supabase.from("marketing_consents").insert((["email", "whatsapp"] as const).map((channel) => ({
    contact_id: contactId, channel, status: granted ? "granted" : "withdrawn", evidence, recorded_by: me.id,
  })));
}

export async function createContact(_: ActionState | null, fd: FormData): Promise<ActionState> {
  const parsed = parseForm(contactSchema, fd);
  if (parsed.fieldErrors) return { fieldErrors: parsed.fieldErrors };
  const supabase = await createClient();

  if (fd.get("confirm") !== "1") {
    const duplicates = await findDuplicates(supabase, parsed.data.email, parsed.data.phone);
    if (duplicates.length) return { duplicates };
  }
  const { note, marketing, created_on, last_contact_on, ...contact } = parsed.data;
  // Date scelte nel modulo: oggi = adesso, un giorno passato = mezzogiorno (ora di Roma).
  const today = romeDayKey(new Date());
  if (created_on && created_on > today) return { fieldErrors: { created_on: t.validation.date } };
  if (last_contact_on && last_contact_on > today) return { fieldErrors: { last_contact_on: t.validation.date } };
  const at = (day?: string) => (!day || day === today ? new Date() : romeLocalToUtc(`${day}T12:00`) ?? new Date()).toISOString();
  const createdAt = at(created_on);
  const lastContactAt = last_contact_on ? at(last_contact_on) : createdAt;
  const company = await resolveCompany(supabase, fd);
  if (company.error) return errorState(company.error);
  const { data, error } = await supabase.from("contacts").insert({ ...contact, created_at: createdAt, last_contact_at: lastContactAt }).select("id").single();
  if (error || !data) return errorState();
  // Nota, consenso e azienda sono indipendenti: si salvano insieme.
  await Promise.all([
    note ? getProfile().then((me) => supabase.from("notes").insert({ contact_id: data.id, body: note, author_id: me.id, created_at: lastContactAt })) : null,
    marketing ? getProfile().then((me) => (can(me.role, "consents.record") ? writeConsent(supabase, data.id, true, "Dichiarato alla creazione del cliente") : null)) : null,
    company.id ? supabase.from("company_contacts").upsert({ contact_id: data.id, company_id: company.id }) : null,
  ]);
  logLater(supabase, { contact_id: data.id, type: "created", summary: "Contatto creato" });
  revalidatePath("/contacts");
  redirect(`/contacts/${data.id}`);
}

export async function updateContact(id: string, _: ActionState | null, fd: FormData): Promise<ActionState> {
  const parsed = parseForm(contactSchema, fd);
  if (parsed.fieldErrors) return { fieldErrors: parsed.fieldErrors };
  const supabase = await createClient();
  const payload = Object.fromEntries(UPDATE_KEYS.map((k) => [k, parsed.data[k] ?? null]));
  const { error } = await supabase.from("contacts").update(payload).eq("id", id);
  if (error) return errorState();
  await logActivity(supabase, { contact_id: id, type: "updated", summary: "Dati del contatto aggiornati" });
  revalidatePath(`/contacts/${id}`); revalidatePath("/contacts");
  return { ok: true };
}

/** Il cliente accetta o non accetta di ricevere offerte (email e WhatsApp): resta lo storico dei consensi. */
export async function setMarketingConsent(contactId: string, granted: boolean) {
  const me = await getProfile();
  if (!can(me.role, "consents.record")) return;
  const supabase = await createClient();
  const { error } = await writeConsent(supabase, contactId, granted, "Registrato dal gestionale");
  if (!error) await logActivity(supabase, { contact_id: contactId, type: "consent", summary: granted ? "Accetta di ricevere offerte" : "Non vuole ricevere offerte" });
  revalidatePath(`/contacts/${contactId}`); revalidatePath("/marketing");
}

export async function addContactTag(contactId: string, fd: FormData) {
  const name = String(fd.get("name") ?? "").trim().slice(0, 40);
  if (!name) return;
  const supabase = await createClient();
  const { data: tags } = await supabase.from("tags").select("id,name");
  let tagId = tags?.find((x) => x.name.toLowerCase() === name.toLowerCase())?.id;
  if (!tagId) {
    const created = await supabase.from("tags").insert({ name }).select("id").single();
    tagId = created.data?.id;
  }
  if (tagId) await supabase.from("contact_tags").upsert({ contact_id: contactId, tag_id: tagId });
  revalidatePath(`/contacts/${contactId}`);
}

export async function removeContactTag(contactId: string, tagId: string) {
  const supabase = await createClient();
  await supabase.from("contact_tags").delete().eq("contact_id", contactId).eq("tag_id", tagId);
  revalidatePath(`/contacts/${contactId}`);
}

export async function archiveContact(id: string) {
  const profile = await getProfile();
  if (!can(profile.role, "contacts.archive")) return;
  const supabase = await createClient();
  await supabase.from("contacts").update({ archived_at: new Date().toISOString() }).eq("id", id);
  await logActivity(supabase, { contact_id: id, type: "archived", summary: "Contatto archiviato" });
  revalidatePath("/contacts");
  redirect("/contacts");
}

/** Unisce `dropId` in `keepId` (funzione SQL atomica, solo owner/admin). */
export async function mergeContacts(keepId: string, dropId: string) {
  const profile = await getProfile();
  if (!can(profile.role, "contacts.merge")) return;
  const supabase = await createClient();
  const { error } = await supabase.rpc("merge_contacts", { keep: keepId, drop_id: dropId });
  if (error) return;
  revalidatePath("/contacts");
  redirect(`/contacts/${keepId}`);
}

const FIELDS = {
  phone: text(40), email: z.email(t.validation.email).max(200).optional(), birthday: dateField, sim_preferences: text(1000),
  source: z.enum(sources).optional(), marketing_fee: z.enum(["yes", "no"]).optional(),
} as const;
export type ContactField = keyof typeof FIELDS;

/** Un campo del cliente modificato al volo (dalla sua scheda o da quella di un lead). Vuoto = cancellato. */
export async function updateContactField(id: string, field: ContactField, revalidate: string, raw: string): Promise<ActionState> {
  const schema = FIELDS[field];
  if (!schema) return errorState();
  const parsed = schema.safeParse(raw.trim() || undefined);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? t.validation.required };
  const v = parsed.data ?? null;
  const value = field === "marketing_fee" ? (v === null ? null : v === "yes") : field === "source" ? v ?? "unknown" : v;
  const supabase = await createClient();
  const { error } = await supabase.from("contacts").update({ [field]: value }).eq("id", id);
  if (error) return errorState();
  revalidatePath(revalidate); revalidatePath(`/contacts/${id}`); revalidatePath("/sales");
  return { ok: true };
}
