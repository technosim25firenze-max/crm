import { describe, expect, it } from "vitest";
import { cohortMoney, fromMetaAds, isMetaSpend, metaCohort, originOf, slices, topSources } from "@/lib/acquisition";

describe("acquisizione", () => {
  it("riconosce clienti da Meta, escluso il social organico", () => {
    expect(fromMetaAds({ source: "meta_ads" })).toBe(true);
    expect(fromMetaAds(undefined, { source: "referral_meta" })).toBe(true);
    expect(originOf({ source: "unknown" }, { source: "direct" })).toBe("unknown"); // vale la scheda
    expect(fromMetaAds({ source: "instagram_organic" })).toBe(false);
    expect(fromMetaAds({ source: "google_ads" }, { source: "meta_ads" })).toBe(false);
  });
  it("conta come Meta solo la pubblicità che lo dice", () => {
    const e = { category: "Pubblicità", supplier: "Meta", description: null };
    expect(isMetaSpend(e)).toBe(true);
    expect(isMetaSpend({ ...e, supplier: "Google" })).toBe(false);
    expect(isMetaSpend({ ...e, category: "Catering" })).toBe(false);
  });
  it("cinque colori, il resto insieme", () => {
    const all = ["meta_ads", "meta_ads", "google_ads", "referral", "search", "direct", "other"] as const;
    const top = topSources([...all]);
    expect(top).toHaveLength(5);
    const out = slices(new Map(all.map((s) => [s, 1])), top, String, String);
    expect(out).toHaveLength(6);
    expect(out.find((x) => x.label === "Altre origini")?.value).toBe(1);
  });
});

describe("prenotazioni dai lead Meta", () => {
  const d = (id: string, over: object) => ({ id, contact_id: "c1", booking_id: null, created_at: "2026-10-05T10:00:00Z", stageKind: "open", total: 100, source: "meta_ads", ...over });
  it("attribuisce al mese del lead anche le prenotazioni successive", () => {
    const { leads, booked } = metaCohort([
      d("lead", {}),
      d("sito", { booking_id: "b1", created_at: "2026-11-20T10:00:00Z", stageKind: "won" }),
      d("prima", { booking_id: "b0", created_at: "2026-09-01T10:00:00Z", stageKind: "won" }),
      d("altro", { contact_id: "c2", source: "google_ads", stageKind: "won" }),
    ], (x) => x.source === "meta_ads", (iso) => iso.slice(0, 7));
    expect(leads.map((x) => x.id)).toEqual(["lead"]);
    expect(booked.map((x) => [x.deal.id, x.month])).toEqual([["sito", "2026-10"]]);
  });
});

describe("ritorno sui lead", () => {
  it("1500 incassati e 1000 da incassare su 500 di spesa: 3x e 5x", () => {
    const d = (id: string, total: number) => ({ id, contact_id: null, booking_id: null, created_at: "2026-11-02T10:00:00Z", stageKind: "won", total });
    const a = d("a", 1500_00), b = d("b", 1000_00);
    const r = cohortMoney([a, b], [a, b], () => 0, (x) => (x.id === "b" ? 1000_00 : 0));
    expect([r.collected / 500_00, r.total / 500_00]).toEqual([3, 5]);
  });
});

describe("nessun doppio conteggio", () => {
  it("lead segnato Prenotato e prenotazione del sito per lo stesso evento contano una volta", () => {
    const base = { contact_id: "c1", stageKind: "won", total: 100, source: "meta_ads", event_date: "2026-12-10" };
    const { booked } = metaCohort([
      { ...base, id: "lead", booking_id: null, created_at: "2026-11-01T10:00:00Z" },
      { ...base, id: "sito", booking_id: "b1", created_at: "2026-11-03T10:00:00Z" },
    ], () => true, (iso) => iso.slice(0, 7));
    expect(booked.map((x) => x.deal.id)).toEqual(["sito"]);
  });
});
