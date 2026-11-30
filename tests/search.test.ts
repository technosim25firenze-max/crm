import { describe, expect, it } from "vitest";
import { fetchAll, searchRows } from "@/lib/search";

const rows = [
  { name: "Città di Firenze // Fioravanti Francesco", email: "info@comune.fi.it", phone: "+39 333 123 4567" },
  { name: "Locanda de' Colli // Sandro Salvatori", email: "sandro@colli.it", phone: null },
  { name: "Ferrari // Filippo Di Maria", email: "filippo@firenze.it", phone: "055 987654" },
];
const find = (q: string) => searchRows(rows, q, (r) => ({ names: [r.name], other: [r.email], phones: [r.phone] })).map((r) => rows.indexOf(r));

describe("ricerca", () => {
  it("trova parti di parola senza distinguere maiuscole e accenti", () => {
    expect(find("IORAVAN")).toEqual([0]);
    expect(find("citta")).toEqual([0]);
    expect(find("f")).toEqual([0, 2]);
  });
  it("accetta più parole in qualsiasi ordine, anche su campi diversi, e la punteggiatura", () => {
    expect(find("francesco fiora")).toEqual([0]);
    expect(find("salva colli")).toEqual([1]);
    expect(find("de' colli, (sandro)")).toEqual([1]);
    expect(find("ferrari filippo@firenze")).toEqual([2]);
    expect(find("ferrari sandro")).toEqual([]);
  });
  it("mette prima chi corrisponde nel nome", () => {
    expect(find("firenze")).toEqual([0, 2]);
    expect(searchRows(["altro", "nome"], "nome", (r) => ({ names: [r], other: ["nome"] }))).toEqual(["nome", "altro"]);
  });
  it("trova i telefoni comunque siano scritti", () => {
    expect(find("3331234")).toEqual([0]);
    expect(find("+39 333-123")).toEqual([0]);
    expect(find("055987")).toEqual([2]);
  });
  it("senza testo restituisce tutto", () => {
    expect(find("  ")).toEqual([0, 1, 2]);
  });
  it("legge tutte le righe a blocchi", async () => {
    const all = Array.from({ length: 2300 }, (_, i) => i);
    expect(await fetchAll(async (a, b) => ({ data: all.slice(a, b + 1) }))).toEqual(all);
  });
});
