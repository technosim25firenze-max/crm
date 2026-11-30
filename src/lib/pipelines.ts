/** Tipo di scheda → tipo di pipeline nel database ("sales" = Eventi, "individuals" = Individuali). */
export type OppKind = "event" | "individual";
export const PIPELINE_KIND: Record<OppKind, "sales" | "individuals"> = { event: "sales", individual: "individuals" };
export const parseKind = (v: unknown): OppKind => (v === "individual" ? "individual" : "event");

/** Tipi di contatto registrabili dalla scheda di un lead. */
export const TOUCH_KINDS = ["Chiamata", "Non risponde", "WhatsApp", "Email", "Instagram", "Visita", "Nota"] as const;
