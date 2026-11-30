import { normalizePhone } from "@/lib/phone";

type Field = string | null | undefined;

/** Testo confrontabile: minuscolo, senza accenti, con la punteggiatura ridotta a spazi. */
export function foldText(value: Field): string {
  return (value ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function matchesPhone(q: string, phones: Field[]): boolean {
  if (!/^[\d\s+\-./()]+$/.test(q)) return false;
  const typed = [q.replace(/\D/g, ""), normalizePhone(q)?.replace(/\D/g, "") ?? ""].filter((d) => d.length >= 3);
  return phones.some((p) => {
    const stored = [(p ?? "").replace(/\D/g, ""), normalizePhone(p ?? "")?.replace(/\D/g, "") ?? ""];
    return typed.some((d) => stored.some((s) => s.includes(d)));
  });
}

/**
 * Filtra e ordina gli elementi in base al testo cercato: ogni parola deve comparire (anche solo in parte, in qualsiasi ordine,
 * senza distinguere maiuscole e accenti) in uno dei campi; i numeri di telefono si confrontano sulle sole cifre.
 * Prima chi corrisponde nel nome, poi chi corrisponde negli altri campi; a parità resta l'ordine di partenza. Senza testo: tutto.
 */
export function searchRows<T>(rows: T[], q: string | undefined, fields: (row: T) => { names: Field[]; other?: Field[]; phones?: Field[] }): T[] {
  const query = (q ?? "").trim().slice(0, 80);
  const words = foldText(query).split(" ").filter(Boolean);
  if (!words.length) return rows;
  const contains = (values: Field[]) => {
    const text = values.map(foldText).join(" ");
    return words.every((w) => text.includes(w));
  };
  const inName: T[] = [], elsewhere: T[] = [];
  for (const row of rows) {
    const { names, other = [], phones = [] } = fields(row);
    if (contains(names)) inName.push(row);
    else if (contains([...names, ...other, ...phones]) || matchesPhone(query, phones)) elsewhere.push(row);
  }
  return [...inName, ...elsewhere];
}

const BATCH = 1000;

/** Tutte le righe di una query, a blocchi (l'API ne restituisce al massimo 1000 per volta). La query deve avere un ordine stabile. */
export async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data } = await page(rows.length, rows.length + BATCH - 1);
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < BATCH) return rows;
  }
}
