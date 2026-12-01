import { describe, expect, it } from "vitest";
import { leadDueCents } from "@/lib/finance";

const pay = (amount_cents: number, source = "manual", kind = "payment") => ({ amount_cents, source, kind });

describe("residuo di un lead (voce Incassato)", () => {
  const booking = { source: "website", status: "confirmed", total_cents: 2490, paid_cents: 498 };
  it("prenotazione online: totale meno quanto dichiarato e quanto registrato a mano", () => {
    expect(leadDueCents({ won: true, totalCents: 2490, booking }, [pay(498, "booking_platform")])).toBe(1992);
    expect(leadDueCents({ won: true, totalCents: 2490, booking }, [pay(498, "booking_platform"), pay(1992)])).toBe(0);
  });
  it("annullata: nulla da incassare", () => {
    expect(leadDueCents({ won: true, totalCents: 2490, booking: { ...booking, status: "cancelled" } }, [])).toBe(0);
  });
  it("evento: solo se vinto, al netto di incassi e rimborsi", () => {
    expect(leadDueCents({ won: true, totalCents: 10000 }, [pay(4000), pay(1000, "manual", "refund")])).toBe(7000);
    expect(leadDueCents({ won: false, totalCents: 10000 }, [])).toBe(0);
  });
});
