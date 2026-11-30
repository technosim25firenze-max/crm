import { describe, expect, it } from "vitest";
import { addDays, relativeDay } from "@/lib/leads";
import { scalePoints, smoothPath } from "@/lib/chart";
import { lastMonths } from "@/lib/finance";
import { parseEuro, vatSplit } from "@/lib/money";

describe("bacheca dei lead", () => {
  const today = "2026-11-29";
  it("mostra date relative e somma i giorni anche a cavallo di mese e anno", () => {
    expect(["2026-11-29", "2026-11-30", "2026-11-28", "2026-12-02", "2026-11-24"].map((d) => relativeDay(d, today))).toEqual(["oggi", "domani", "ieri", "tra 3 g", "5 g fa"]);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays(today, 7)).toBe("2026-12-06");
  });
  it("scorpora l'IVA da un totale IVA inclusa", () => {
    expect(vatSplit(parseEuro("1.220,00")!, 22)).toEqual({ net: 100000, vat: 22000 });
  });
});

describe("grafici", () => {
  it("disegna una curva che passa dai punti e resta nel riquadro", () => {
    const pts = scalePoints([0, 10, 10, 5]);
    expect(pts).toEqual([[0, 36], [(1 / 3) * 100, 4], [(2 / 3) * 100, 4], [100, 20]]);
    const d = smoothPath(pts);
    expect(d.startsWith("M 0 36 C")).toBe(true);
    expect(d.endsWith("100 20")).toBe(true);
    const ys = [...d.matchAll(/-?\d+(?:\.\d+)? (-?\d+(?:\.\d+)?)/g)].map((m) => Number(m[1]));
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(4);
    expect(Math.max(...ys)).toBeLessThanOrEqual(36);
    expect(smoothPath([[0, 1]])).toBe("");
  });
  it("elenca gli ultimi mesi a cavallo d'anno", () => {
    expect(lastMonths("2027-01-15", 3)).toEqual(["2026-11", "2026-12", "2027-01"]);
  });
});
