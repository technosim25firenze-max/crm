import type { SupabaseClient } from "@supabase/supabase-js";
import { after } from "next/server";
import type { z } from "zod";
import { t } from "@/lib/i18n/it";
import { normalizeEmail, normalizePhone } from "@/lib/phone";

export interface DuplicateMatch { id: string; display_name: string | null; email: string | null; phone: string | null }

export interface ActionState {
  ok?: boolean;
  id?: string;
  error?: string;
  fieldErrors?: Record<string, string>;
  duplicates?: DuplicateMatch[];
  warning?: string;
}

/** FormData → oggetto; stringhe vuote diventano undefined. */
export function formToObject(fd: FormData): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [k, v] of fd.entries()) {
    if (typeof v !== "string" || k.startsWith("$ACTION")) continue;
    const s = v.trim();
    out[k] = s === "" ? undefined : s;
  }
  return out;
}

export function parseForm<S extends z.ZodType>(schema: S, fd: FormData):
  { data: z.output<S>; fieldErrors?: undefined } | { data?: undefined; fieldErrors: Record<string, string> } {
  const r = schema.safeParse(formToObject(fd));
  if (r.success) return { data: r.data };
  const fieldErrors: Record<string, string> = {};
  for (const issue of r.error.issues) {
    const key = String(issue.path[0] ?? "_form");
    fieldErrors[key] ??= issue.message;
  }
  return { fieldErrors };
}

export async function logActivity(
  supabase: SupabaseClient,
  a: { contact_id?: string; company_id?: string; opportunity_id?: string; type: string; summary: string },
) {
  await supabase.from("activities").insert(a);
}

/** Come `logActivity`, ma dopo la risposta: nelle creazioni non fa aspettare chi salva. */
export function logLater(supabase: SupabaseClient, a: Parameters<typeof logActivity>[1]) {
  after(() => logActivity(supabase, a));
}

/** Cerca contatti con stessa email o stesso telefono (normalizzati). Mai solo per nome. */
export async function findDuplicates(
  supabase: SupabaseClient, email: string | null | undefined, phone: string | null | undefined, excludeId?: string,
): Promise<DuplicateMatch[]> {
  const found = new Map<string, DuplicateMatch>();
  const e = normalizeEmail(email);
  const p = normalizePhone(phone);
  const cols = "id,display_name,email,phone";
  const match = async (column: string, value: string | null) => {
    if (!value) return [];
    let q = supabase.from("contacts").select(cols).is("archived_at", null).eq(column, value).limit(5);
    if (excludeId) q = q.neq("id", excludeId);
    return ((await q).data ?? []) as DuplicateMatch[];
  };
  // Le due ricerche partono insieme.
  (await Promise.all([match("email_norm", e), match("phone_norm", p)])).flat().forEach((r) => found.set(r.id, r));
  return [...found.values()];
}

export const errorState = (message?: string): ActionState => ({ error: message ?? t.common.genericError });
