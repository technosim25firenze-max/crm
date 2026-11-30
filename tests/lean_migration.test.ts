import { describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const dir = join(process.cwd(), "supabase/migrations");
const files = readdirSync(dir).sort().filter((f) => !f.includes("storage"));
const apply = (db: PGlite, f: string) => db.exec(`begin; ${readFileSync(join(dir, f), "utf8")}; commit;`);

describe("migrazione lean sui dati esistenti", () => {
  it("conserva i lead, copia la spesa pubblicitaria tra le spese e non tocca le date", async () => {
    const db = new PGlite();
    await db.exec(`create schema auth; create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}');
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$; create role authenticated;`);
    const idx = files.indexOf("20261129000020_lean_crm.sql");
    for (const f of files.slice(0, idx)) await apply(db, f);
    await db.exec(`insert into opportunities (pipeline_id, stage_id, name, source, updated_at)
      select p.id, s.id, 'Vecchio lead', 'meta_ads', '2026-01-01' from pipelines p join pipeline_stages s on s.pipeline_id = p.id where p.kind = 'sales' and s.position = 1;
      insert into marketing_spend (platform, campaign, period_start, period_end, amount_cents) values ('meta', 'Autunno', '2026-10-01', '2026-10-31', 50000)`);
    const before = (await db.query("select updated_at::text, last_contact_at::text from opportunities")).rows;
    await apply(db, files[idx]);
    expect((await db.query("select updated_at::text, last_contact_at::text from opportunities")).rows).toEqual(before);
    expect((await db.query("select channel, catering_mode, marketing_fee from opportunities")).rows).toEqual([{ channel: "meta_form", catering_mode: "none", marketing_fee: null }]);
    expect((await db.query("select e.total_cents, e.description, c.name from expenses e join expense_categories c on c.id = e.category_id")).rows)
      .toEqual([{ total_cents: 50000, description: "Autunno", name: "Pubblicità" }]);
  });
});
