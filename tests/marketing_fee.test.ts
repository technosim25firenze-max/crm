import { describe, expect, it } from "vitest";
import { dealTotal, DEFAULT_FEE, feeApplies, feeCents } from "@/lib/marketing-fee";
import { periodResult } from "@/lib/finance";
import { personalize, selectAudience, upcomingBirthdays } from "@/lib/audience";
import { createDb } from "./db";

const pay = { kind: "payment", amount_cents: 122000, vat_rate: 22 };

describe("compenso marketing", () => {
  it("si applica ai social in automatico, con la scelta manuale che prevale", () => {
    expect(feeApplies({ source: "meta_ads" }, null)).toBe(true);
    expect(feeApplies({ source: "unknown", channel: "instagram_dm" }, null)).toBe(true);
    expect(feeApplies(null, { source: "facebook_organic" })).toBe(true);
    expect(feeApplies({ source: "word_of_mouth" }, { source: "direct" })).toBe(false);
    expect(feeApplies({ source: "word_of_mouth" }, { marketing_fee: true })).toBe(true);
    expect(feeApplies({ source: "meta_ads", marketing_fee: false }, { marketing_fee: true })).toBe(false);
  });
  it("calcola sul lordo o sul netto e sottrae i rimborsi", () => {
    const d = { source: "meta_ads" };
    expect(feeCents(pay, d, null, DEFAULT_FEE)).toBe(20000); // predefinito: IVA esclusa
    expect(feeCents(pay, d, null, { ...DEFAULT_FEE, on: "gross" })).toBe(24400);
    expect(feeCents(pay, d, null, { ...DEFAULT_FEE, on: "net" })).toBe(20000);
    expect(feeCents({ ...pay, kind: "refund" }, d, null, { ...DEFAULT_FEE, on: "gross" })).toBe(-24400);
  });
  it("può escludere il catering, a parte o incluso", () => {
    const s = { ...DEFAULT_FEE, on: "gross" as const, catering: false };
    const separate = { source: "meta_ads", value_cents: 91500, catering_mode: "separate", catering_cents: 30500 };
    expect(dealTotal(separate)).toBe(122000);
    expect(feeCents(pay, separate, null, s)).toBe(18300);
    expect(feeCents(pay, { ...separate, value_cents: 122000, catering_mode: "included" }, null, s)).toBe(18300);
    expect(dealTotal({ value_cents: null, catering_mode: "included", catering_cents: 100 })).toBeNull();
  });
});

describe("migrazione lean", () => {
  it("crea categorie e impostazioni e assegna il canale ai lead Meta", async () => {
    const db = await createDb();
    const cats = await db.query<{ name: string; role: string | null }>("select name, role from expense_categories where name in ('Compenso marketing','Trasporto','Content team') order by name");
    expect(cats.rows).toEqual([{ name: "Compenso marketing", role: "marketing_fee" }, { name: "Content team", role: null }, { name: "Trasporto", role: null }]);
    expect((await db.query("select marketing_fee_percent::float p from organization_settings")).rows).toEqual([{ p: 20 }]);
    const lead = await db.query<{ channel: string }>(`insert into opportunities (pipeline_id, stage_id, name, source)
      select p.id, s.id, 'Lead', 'meta_lead_ads' from pipelines p join pipeline_stages s on s.pipeline_id = p.id where p.kind = 'sales' and s.position = 1 returning channel`);
    expect(lead.rows[0].channel).toBe("meta_form");
  });
});

describe("conto del periodo", () => {
  it("non sottrae due volte il compenso già pagato", () => {
    const r = periodResult([{ ...pay, fee_cents: 24400, stripe_fee_cents: 500 }], [{ total_cents: 10000, isFee: false }, { total_cents: 24400, isFee: true }]);
    expect(r).toEqual({ collected: 122000, vat: 22000, expenses: 10500, stripeFees: 500, feeDue: 24400, feePaid: 24400, result: 87100 });
  });
});

describe("pubblici e compleanni", () => {
  const p = (id: string, birthday: string | null, extra = {}) => ({ id, name: id, first_name: id, email: null, phone: null, birthday, tags: [], preferences: null, consent: false, sessions: 0, last_visit: null, event_lead: false, ...extra });
  it("trova i prossimi compleanni anche a cavallo d'anno e il 29 febbraio", () => {
    expect(upcomingBirthdays([p("a", "1990-01-03"), p("b", "1985-12-29"), p("c", "1980-06-01")], "2026-12-28").map((x) => [x.id, x.in_days])).toEqual([["b", 1], ["a", 6]]);
    expect(upcomingBirthdays([p("d", "2000-02-29")], "2027-02-27").map((x) => x.in_days)).toEqual([1]);
  });
  it("filtra i pubblici", () => {
    const people = [p("vecchio", null, { sessions: 2, last_visit: "2026-01-01" }), p("recente", "1990-11-01", { sessions: 1, last_visit: "2026-11-20", tags: ["VIP"] }), p("lead", null, { event_lead: true })];
    const ids = (o: Parameters<typeof selectAudience>[1]) => selectAudience(people, o, "2026-11-29").map((x) => x.id);
    expect(ids({ audience: "inactive" })).toEqual(["vecchio"]);
    expect(ids({ audience: "birthdays" })).toEqual(["recente"]);
    expect(ids({ audience: "events" })).toEqual(["lead"]);
    expect(ids({ audience: "all", tag: "VIP" })).toEqual(["recente"]);
  });
  it("personalizza il testo", () => {
    expect(personalize("Ciao {nome}, auguri!", "Anna")).toBe("Ciao Anna, auguri!");
    expect(personalize("Ciao {Nome}, auguri!", null)).toBe("Ciao, auguri!");
  });
});
