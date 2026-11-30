/** Come ci ha contattato un lead (diverso dall'origine, cioè da dove ci ha conosciuto). */
export const CHANNELS = {
  meta_form: "Modulo Meta", phone: "Telefono", whatsapp: "WhatsApp", instagram_dm: "Instagram DM", email: "Email", website: "Sito", walk_in: "Di persona", other: "Altro",
} as const;
export type Channel = keyof typeof CHANNELS;
export const CHANNEL_KEYS = Object.keys(CHANNELS) as [Channel, ...Channel[]];

/** Origine proposta quando non è indicata ma il canale la rivela. */
export const sourceForChannel = (c: Channel | undefined) =>
  c === "meta_form" ? "meta_ads" : c === "instagram_dm" ? "instagram_organic" : c === "website" ? "website_form" : undefined;
