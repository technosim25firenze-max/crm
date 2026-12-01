import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { mapEvent } from "@/integrations/bookings/mapper";
import { euroToIso, isoToEuro, parseTime, typeDate } from "@/lib/date-input";
import { normalizeSource, storedSources } from "@/lib/sources";
import { addUser, asUser, createDb } from "./db";

const booking = (over: object = {}) => ({ id: "b1", status: "CONFIRMED", start_at: "2026-12-01T18:00:00+01:00", end_at: "2026-12-01T19:00:00+01:00", cost_amount: 90, ...over });
const paidOf = (payment: object | null, bookings: object[]) => {
  const m = mapEvent({ id: "e", type: "booking.created", data: { payment, bookings } });
  if (!m.ok || m.kind !== "bookings") throw new Error("mapper");
  return m.bookings.map((b) => b.paid_cents);
};

describe("importi dal webhook = già incassati", () => {
  it("usa l'incassato dichiarato; se manca, l'intero importo", () => {
    expect(paidOf({ total: 90, paid_amount: 45 }, [booking()])).toEqual([4500]);
    expect(paidOf({ total: 90, paid_amount: 0 }, [booking()])).toEqual([9000]);
    expect(paidOf(null, [booking()])).toEqual([9000]);
    expect(paidOf({ total: 80 }, [booking({ cost_amount: null })])).toEqual([8000]);
  });
  it("le prenotazioni annullate non generano incassi", () => {
    expect(paidOf({ total: 90 }, [booking({ status: "CANCELLED" })])).toEqual([0]);
    expect(paidOf(null, [booking(), booking({ id: "b2", status: "CANCELLED" })])).toEqual([9000, 0]);
  });

  it("la migrazione registra quelle già arrivate, senza contare due volte gli incassi a mano", async () => {
    const db = await createDb();
    const owner = await addUser(db, "o@x.it");
    const ins = async (ext: string, status = "confirmed") => (await db.query<{ id: string }>(
      "insert into bookings (source,external_id,starts_at,ends_at,status,total_cents,paid_cents) values ('website',$1,now(),now(),$2,9000,0) returning id", [ext, status])).rows[0].id;
    const free = await ins("a"), partly = await ins("b"), cancelled = await ins("c", "cancelled");
    await db.query("insert into payments (kind,booking_id,amount_cents,vat_rate,method,recorded_by) values ('payment',$1,3000,22,'cash',$2)", [partly, owner]);
    const sql = readFileSync(join(process.cwd(), "supabase/migrations/20261201000022_bookings_paid_fee.sql"), "utf8");
    const backfill = sql.slice(sql.indexOf("with manual as"));
    await db.exec(backfill);
    await db.exec(backfill);
    const total = async (id: string) => (await db.query<{ n: number }>("select coalesce(sum(amount_cents),0)::int n from payments where booking_id=$1", [id])).rows[0].n;
    expect([await total(free), await total(partly), await total(cancelled)]).toEqual([9000, 9000, 0]);
    expect((await db.query<{ marketing_fee_on: string }>("select marketing_fee_on from organization_settings")).rows[0].marketing_fee_on).toBe("net");

    const c = (await db.query<{ id: string }>("insert into contacts (first_name) values ('A') returning id")).rows[0].id;
    await db.query("insert into activities (contact_id,type,summary,actor_id) values ($1,'updated','prima',$2)", [c, owner]);
    await asUser(db, owner, () => db.query("update activities set summary='dopo'"));
    expect((await db.query<{ summary: string }>("select summary from activities")).rows[0].summary).toBe("dopo");
  });
});

describe("date europee", () => {
  it("converte gg/mm/aaaa e rifiuta date inesistenti", () => {
    expect(["1/12/2026", "01.12.26", "01122026"].map(euroToIso)).toEqual(["2026-12-01", "2026-12-01", "2026-12-01"]);
    expect(["31/02/2026", "12/31/2026", "ciao", ""].map(euroToIso)).toEqual([null, null, null, null]);
    expect(isoToEuro("2026-12-01")).toBe("01/12/2026");
  });
  it("aggiunge le barre mentre si scrive", () => {
    let text = "";
    for (const ch of "05122026") text = typeDate(text + ch, text);
    expect(text).toBe("05/12/2026");
    expect(typeDate("05", "05/")).toBe("05");
    expect(["930", "9:30", "18", "25:00"].map(parseTime)).toEqual(["09:30", "09:30", "18:00", null]);
  });
});

describe("filtro per origine", () => {
  it("comprende i valori storici", () => {
    expect(storedSources("meta_ads")).toEqual(expect.arrayContaining(["meta_ads", "meta_lead_ads"]));
    for (const raw of storedSources("other")) expect(normalizeSource(raw)).toBe("other");
  });
});
