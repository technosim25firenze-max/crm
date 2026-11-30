import type { SupabaseClient } from "@supabase/supabase-js";

/** Nomi dei simulatori già usati, per il modulo prenotazione. */
export async function loadBookingFormData(supabase: SupabaseClient) {
  const { data } = await supabase.from("bookings").select("resource_name").eq("is_test", false).not("resource_name", "is", null).order("starts_at", { ascending: false }).limit(300);
  return { resources: [...new Set((data ?? []).map((r) => r.resource_name as string))].sort() };
}
