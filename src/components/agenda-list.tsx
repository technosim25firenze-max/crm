import Link from "@/components/nav-link";
import { Badge, Card } from "@/components/ui";
import { ContactActions } from "@/components/contact-actions";
import { relativeDay } from "@/lib/leads";
import { formatEuro } from "@/lib/format";
import type { AgendaItem } from "@/lib/agenda";

const dayFmt = new Intl.DateTimeFormat("it-IT", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/** Calendario a elenco, un blocco per giorno. `actions` aggiunge un menu a ogni riga. */
export function AgendaList({ items, today, actions }: { items: AgendaItem[]; today: string; actions?: (item: AgendaItem) => React.ReactNode }) {
  const days = [...Map.groupBy(items, (i) => i.day)];
  return (
    <Card className="overflow-hidden">
      {days.map(([day, list]) => (
        <section key={day} className="border-b border-border last:border-0">
          <h3 className="flex justify-between bg-subtle px-4 py-1.5 text-xs font-semibold capitalize text-muted">
            {dayFmt.format(new Date(`${day}T00:00:00Z`))}<span className="font-normal normal-case">{relativeDay(day, today)}</span>
          </h3>
          <ul className="divide-y divide-border">
            {list.map((i) => (
              <li key={i.key} className="relative flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-hover">
                <span className={`w-12 shrink-0 text-xs tabular-nums ${i.type === "event" ? "font-semibold text-brand" : "text-muted"}`}>{i.at ?? "Evento"}</span>
                <div className="min-w-0 flex-1">
                  {/* Il collegamento copre tutta la riga; contatti e menu restano sopra. */}
                  <Link href={i.href} className="block truncate font-medium after:absolute after:inset-0">{i.title}</Link>
                  <p className="truncate text-xs text-muted">{i.sub}</p>
                </div>
                <Badge tone={i.badge.tone} className="hidden shrink-0 sm:inline-flex">{i.badge.label}</Badge>
                <span className="hidden w-24 shrink-0 text-right text-[13px] tabular-nums sm:block">{i.total != null ? formatEuro(i.total) : ""}</span>
                <div className="relative z-10 flex shrink-0 items-center gap-1.5"><ContactActions phone={i.phone} email={i.email} compact />{actions?.(i)}</div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Card>
  );
}
