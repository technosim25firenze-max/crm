/** Regole della bacheca dei lead: date relative. */
const dayNumber = (key: string) => { const [y, m, d] = key.split("-").map(Number); return Date.UTC(y, m - 1, d) / 86400000; };

/** "oggi", "domani", "ieri", "tra 3 g", "5 g fa" tra due chiavi YYYY-MM-DD. */
export function relativeDay(key: string, today: string): string {
  const n = dayNumber(key) - dayNumber(today);
  if (n === 0) return "oggi";
  if (n === 1) return "domani";
  if (n === -1) return "ieri";
  return n > 0 ? `tra ${n} g` : `${-n} g fa`;
}

/** Chiave YYYY-MM-DD spostata di `days` giorni. */
export const addDays = (key: string, days: number) => new Date((dayNumber(key) + days) * 86400000).toISOString().slice(0, 10);
