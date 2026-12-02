"use client";
import { useActionState, useEffect } from "react";
import { Modal } from "@/components/ui/dialog";
import { FieldGroup, FormFooter } from "@/components/ui";
import { CompanyPicker } from "@/components/company-picker";
import { SubmitButton } from "@/components/submit-button";
import { setOpportunityCompany } from "@/lib/actions/companies";
import { t } from "@/lib/i18n/it";

type Company = { id: string; name: string } | null;

function Form({ opportunityId, company, onDone }: { opportunityId: string; company: Company; onDone: () => void }) {
  const [state, action] = useActionState(setOpportunityCompany.bind(null, opportunityId), null);
  useEffect(() => { if (state?.ok) onDone(); }, [state, onDone]);
  return (
    <form action={action} className="space-y-4">
      {/* Spazio sotto il campo: l'elenco delle aziende si apre dentro la finestra. */}
      <FieldGroup label={t.sales.company} className="min-h-80"><CompanyPicker initial={company} /></FieldGroup>
      {state?.error && <p role="alert" className="text-sm text-brand">{state.error}</p>}
      <FormFooter><SubmitButton>{t.common.save}</SubmitButton></FormFooter>
    </form>
  );
}

/** Collega, cambia o toglie l'azienda di un lead. */
export function CompanyLinkButton({ opportunityId, company, menu }: { opportunityId: string; company: Company; menu?: boolean }) {
  const label = company ? "Cambia azienda" : "Collega azienda";
  return (
    <Modal trigger={label} title={label} variant="secondary" size="sm" menu={menu}>
      {(close) => <Form opportunityId={opportunityId} company={company} onDone={close} />}
    </Modal>
  );
}
