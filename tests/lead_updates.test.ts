import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { mapLead } from "@/integrations/leads/process";
import { leadVat } from "@/lib/money";
import { buildThread } from "@/lib/thread";
import { addUser, asUser, createDb } from "./db";

describe("IVA del valore di un lead", () => {
  it("è il 22% secco dell'importo", () => {
    expect(leadVat(100000)).toBe(22000);
    expect(leadVat(100000, { gross: null, vat: 0 })).toBe(22000);
  });
  it("si ricalcola se era automatica (anche col vecchio scorporo), resta se scritta a mano", () => {
    expect(leadVat(200000, { gross: 100000, vat: 22000 })).toBe(44000);
    expect(leadVat(200000, { gross: 122000, vat: 22000 })).toBe(44000);
    expect(leadVat(200000, { gross: 100000, vat: 10000 })).toBe(10000);
    expect(leadVat(5000, { gross: 100000, vat: 10000 })).toBe(5000);
    expect(leadVat(200000, { gross: 100000, vat: 0 })).toBe(0);
  });
});

describe("cronologia del lead", () => {
  const created = { id: "1", type: "created", summary: "Lead creato", created_at: "2026-11-29T10:00:00Z", actor_id: "u" };
  it("ha sempre una sola voce 'Lead creato', alla data del lead e non eliminabile", () => {
    for (const activities of [[], [created]]) {
      const items = buildThread({ notes: [], activities, leadCreatedAt: "2026-11-20T08:00:00Z" });
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({ summary: "Lead creato", at: "2026-11-20T08:00:00Z", locked: true });
    }
  });
});

describe("data di Meta", () => {
  const payload = { data: { "e-mail": "anna@x.it", nome_e_cognome: "Anna" }, leadgenId: "1", dateCreated: "2026-11-20T08:00:00.000Z" };
  it("viene letta dal payload; se illeggibile si ignora", () => {
    expect(mapLead(payload)).toMatchObject({ lead: { created_at: "2026-11-20T08:00:00.000Z" } });
    expect(mapLead({ ...payload, dateCreated: "boh" })).toMatchObject({ lead: { created_at: null } });
  });

  it("la migrazione la applica ai lead già arrivati e permette di eliminare gli aggiornamenti", async () => {
    const db = await createDb();
    const m = mapLead(payload);
    if (!m.ok || m.kind !== "lead") throw new Error("mapper");
    await db.query("insert into webhook_events (provider,dedupe_key,payload,status) values ('meta_leads','1',$1::jsonb,'processed')", [JSON.stringify(payload)]);
    const opp = (await db.query<{ id: string }>("select upsert_lead($1::jsonb) id", [JSON.stringify(m.lead)])).rows[0].id;
    // Le due istruzioni della migrazione sono già applicate sul database vuoto: si riesegue solo l'allineamento delle date.
    const sql = readFileSync(join(process.cwd(), "supabase/migrations/20261130000021_lead_updates.sql"), "utf8");
    await db.exec(sql.slice(sql.indexOf("alter table opportunities disable")));
    const row = (await db.query<{ created_at: Date }>("select created_at from opportunities where id=$1", [opp])).rows[0];
    expect(row.created_at.toISOString()).toBe("2026-11-20T08:00:00.000Z");

    const owner = await addUser(db, "owner@x.it"), staff = await addUser(db, "staff@x.it");
    await db.query("update profiles set role='owner', active=true where id=$1", [owner]);
    await db.query("update profiles set role='staff', active=true where id=$1", [staff]);
    await db.query("insert into activities (opportunity_id,type,summary,actor_id) values ($1,'stage','Fase',$2)", [opp, owner]);
    const left = async () => (await db.query<{ n: number }>("select count(*)::int n from activities")).rows[0].n;
    await asUser(db, staff, () => db.query("delete from activities"));
    expect(await left()).toBe(1);
    await asUser(db, owner, () => db.query("delete from activities"));
    expect(await left()).toBe(0);
  });
});
