import { ConfirmButton } from "@/components/forms";
import { collectContactDues } from "@/lib/actions/finance";
import type { Due } from "@/lib/contact-dues";
import { formatEuro } from "@/lib/format";

/** Voce "Incassato" del menu di un cliente: con un OK registra come incassato tutto ciò che manca. */
export function CollectDuesButton({ contactId, dues }: { contactId: string; dues: Due[] }) {
  if (!dues.length) return null;
  const total = dues.reduce((a, x) => a + x.due, 0);
  const detail = dues.map((x) => `${x.label}: ${formatEuro(x.due)}`).join(" · ");
  return <ConfirmButton menu variant="secondary" label="Incassato" title={`Segnare ${formatEuro(total)} come incassati?`} body={`${detail}. Verrà registrato con data di oggi.`}
    confirmLabel="OK" action={collectContactDues.bind(null, contactId, total)} />;
}
