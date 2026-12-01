/** Date scritte all'europea (gg/mm/aaaa) ↔ formato ISO usato dal server. */
export function isoToEuro(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}

/** "1/12/2026", "01.12.26", "01122026" → "2026-12-01"; null se la data non esiste. */
export function euroToIso(text: string): string | null {
  const s = text.trim();
  const m = /^(\d{1,2})[/.\- ](\d{1,2})[/.\- ](\d{4}|\d{2})$/.exec(s) ?? /^(\d{2})(\d{2})(\d{4})$/.exec(s);
  if (!m) return null;
  const d = Number(m[1]), mo = Number(m[2]), y = Number(m[3].length === 2 ? `20${m[3]}` : m[3]);
  const date = new Date(Date.UTC(y, mo - 1, d));
  return y >= 1900 && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d ? date.toISOString().slice(0, 10) : null;
}

/** Mette da sé le barre mentre si scrivono solo cifre ("0112" → "01/12"). Il testo con separatori resta com'è. */
export function typeDate(next: string, previous: string): string {
  if (next.length < previous.length || !/^\d+$/.test(next.replace(/\//g, ""))) return next;
  if (/^\d{2}$/.test(next) || /^\d{2}\/\d{2}$/.test(next)) return `${next}/`;
  const glued = /^(\d{2}\/)(\d{2})(\d+)$/.exec(next) ?? /^(\d{2})(\d)$/.exec(next);
  if (!glued) return next;
  return glued.length === 4 ? `${glued[1]}${glued[2]}/${glued[3]}` : `${glued[1]}/${glued[2]}`;
}

/** "930", "9:30", "09.30" → "09:30"; null se non è un orario. */
export function parseTime(text: string): string | null {
  const m = /^(\d{1,2})(?:[:.]?(\d{2}))?$/.exec(text.trim());
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2] ?? 0);
  return h < 24 && min < 60 ? `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}` : null;
}
