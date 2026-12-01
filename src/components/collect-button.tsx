import { ConfirmButton } from "@/components/forms";
import { collectLeadDue } from "@/lib/actions/finance";
import { formatEuro } from "@/lib/format";

/** Voce "Incassato" del menu di un lead: con un OK registra come incassato ciò che manca. */
export function CollectDueButton({ opportunityId, name, due }: { opportunityId: string; name: string; due: number }) {
  if (due <= 0) return null;
  return <ConfirmButton menu variant="secondary" label="Incassato" title={`Segnare ${formatEuro(due)} come incassati?`} body={`${name}. Verrà registrato con data di oggi.`}
    confirmLabel="OK" action={collectLeadDue.bind(null, opportunityId, due)} />;
}
