import "server-only";
import { dealTitle } from "@/lib/format";
import type { createClient } from "@/lib/supabase/server";
import type { EventOption } from "@/components/finance-forms";

type Db = Awaited<ReturnType<typeof createClient>>;

/** Eventi a cui si può collegare un incasso o una spesa (esclusi i "non interessato"), i più recenti per primi. */
export async function loadEventOptions(db: Db): Promise<EventOption[]> {
  const { data } = await db.from("opportunities").select("id,name,event_date,companies(name),contacts(display_name),pipeline_stages!inner(kind)")
    .eq("kind", "event").neq("pipeline_stages.kind", "lost").order("created_at", { ascending: false }).limit(300);
  return (data ?? []).map((d) => ({
    id: d.id,
    label: [dealTitle((d.companies as unknown as { name: string } | null)?.name, (d.contacts as unknown as { display_name: string } | null)?.display_name, d.name),
      d.event_date ? d.event_date.split("-").reverse().join("/") : null].filter(Boolean).join(" · "),
  }));
}

export async function loadExpenseCategories(db: Db): Promise<{ id: string; name: string }[]> {
  const { data } = await db.from("expense_categories").select("id,name").order("name");
  return data ?? [];
}
