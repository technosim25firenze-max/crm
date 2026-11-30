import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { DEFAULT_FEE, type FeeSettings } from "@/lib/marketing-fee";

export async function loadFeeSettings(db: Awaited<ReturnType<typeof createClient>>): Promise<FeeSettings> {
  const { data } = await db.from("organization_settings").select("marketing_fee_percent,marketing_fee_on,marketing_fee_catering").single();
  return data ? { percent: Number(data.marketing_fee_percent), on: data.marketing_fee_on, catering: data.marketing_fee_catering } : DEFAULT_FEE;
}
