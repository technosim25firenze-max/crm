"use client";
import { useStickyForm } from "@/components/sticky-form";
import { useActionState, useEffect } from "react";
import { Modal } from "@/components/ui/dialog";
import { Field, Input, Textarea, type ButtonVariant } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { ContactForm, CompanyForm } from "@/components/entity-form";
import { createContact, updateContact } from "@/lib/actions/contacts";
import { createCompany, updateCompany } from "@/lib/actions/companies";
import { addDocument, addNote, updateEntry } from "@/lib/actions/related";
import { Pencil } from "lucide-react";
import { DateInput } from "@/components/date-input";
import { romeDayKey } from "@/lib/format";
import { t } from "@/lib/i18n/it";
import type { ActionState } from "@/lib/actions/shared";
import type { Company, Contact } from "@/lib/types";

type Action = (prev: ActionState | null, fd: FormData) => Promise<ActionState>;
type Parent = { contact_id: string } | { company_id: string } | { opportunity_id: string };

export const NewContactButton = ({ menu }: { menu?: boolean }) => (
  <Modal trigger={t.contacts.new} title={t.contacts.new} menu={menu}><ContactForm action={createContact} /></Modal>
);
export const NewCompanyButton = () => (
  <Modal trigger={t.contacts.newCompany} title={t.contacts.newCompany}><CompanyForm action={createCompany} /></Modal>
);
export const EditContactButton = ({ contact, menu }: { contact: Contact; menu?: boolean }) => (
  <Modal trigger={t.common.edit} variant="secondary" title={t.common.edit} menu={menu}>
    {(close) => <ContactForm contact={contact} action={updateContact.bind(null, contact.id)} onDone={close} />}
  </Modal>
);
export const EditCompanyButton = ({ company, menu }: { company: Company; menu?: boolean }) => (
  <Modal trigger={t.common.edit} variant="secondary" title={t.common.edit} menu={menu}>
    {(close) => <CompanyForm company={company} action={updateCompany.bind(null, company.id)} onDone={close} />}
  </Modal>
);

/** Modale di conferma per azioni irreversibili o delicate. `action` è una server action già legata ai parametri. */
export function ConfirmButton({ label, title, body, action, variant = "danger", size = "md", menu = false, confirmLabel = t.common.confirm }: {
  confirmLabel?: string; label: string; title: string; body: string; action: () => Promise<void>; variant?: ButtonVariant; size?: "md" | "sm"; menu?: boolean;
}) {
  return (
    <Modal trigger={label} title={title} description={body} variant={variant} size={size} menu={menu}>
      <form action={action} className="flex justify-end"><SubmitButton variant={variant === "danger" ? "primary" : variant}>{confirmLabel}</SubmitButton></form>
    </Modal>
  );
}

/** Form che si svuota dopo il salvataggio (note, documenti, consensi). */
function ResettingForm({ action, children, }: { action: Action; children: (s: ActionState | null) => React.ReactNode }) {
  const [state, formAction] = useActionState(action, null);
  const sticky = useStickyForm(state, true);
  return (
    <form {...sticky} action={formAction} className="space-y-3">
      {children(state)}
      {state?.error && <p role="alert" className="text-sm text-brand">{state.error}</p>}
    </form>
  );
}

export function NoteForm({ parent }: { parent: Parent }) {
  return (
    <ResettingForm action={addNote.bind(null, parent)}>
      {(s) => (
        <>
          <Field label={t.notes.add} error={s?.fieldErrors?.body}><Textarea name="body" placeholder={t.notes.placeholder} required /></Field>
          <div className="flex justify-end"><SubmitButton>{t.notes.add}</SubmitButton></div>
        </>
      )}
    </ResettingForm>
  );
}

/** Matita su una voce della cronologia: testo e data. */
export function EditEntryButton({ parent, kind, id, text, date }: { parent: Parent; kind: "note" | "event"; id: string; text: string; date: string }) {
  return (
    <Modal trigger={<><Pencil size={14} aria-hidden="true" /><span className="sr-only">{t.common.edit}</span></>} title="Modifica aggiornamento" variant="ghost" size="sm" triggerClassName="relative px-2">
      {(close) => (
        <ResettingFormClose action={updateEntry.bind(null, parent, kind, id)} close={close}>
          {(s) => (
            <>
              <Field label="Testo" error={s?.fieldErrors?.body}><Textarea name="body" rows={4} defaultValue={text} required autoFocus /></Field>
              <Field label="Avvenuto il" error={s?.fieldErrors?.date}><DateInput name="date" defaultValue={date} max={romeDayKey(new Date())} /></Field>
              <div className="flex justify-end"><SubmitButton>{t.common.save}</SubmitButton></div>
            </>
          )}
        </ResettingFormClose>
      )}
    </Modal>
  );
}

export function DocumentForm({ parent }: { parent: Parent }) {
  return (
    <Modal trigger={t.documents.add} variant="secondary" title={t.documents.add} description={t.documents.hint}>
      {(close) => (
        <ResettingFormClose action={addDocument.bind(null, parent)} close={close}>
          {(s) => (
            <>
              <Field label={t.documents.title} error={s?.fieldErrors?.title}><Input name="title" required autoFocus /></Field>
              <Field label={t.documents.category}><Input name="category" placeholder="Contratto, preventivo…" /></Field>
              <Field label={t.documents.url} error={s?.fieldErrors?.url}><Input name="url" placeholder="https://" /></Field>
              <Field label={t.documents.upload} error={s?.fieldErrors?.file}>
                <input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg,.csv,.docx,.xlsx" className="block w-full text-sm" />
              </Field>
              <div className="flex justify-end"><SubmitButton>{t.common.save}</SubmitButton></div>
            </>
          )}
        </ResettingFormClose>
      )}
    </Modal>
  );
}

function ResettingFormClose({ action, close, children }: { action: Action; close: () => void; children: (s: ActionState | null) => React.ReactNode }) {
  const [state, formAction] = useActionState(action, null);
  const sticky = useStickyForm();
  useEffect(() => { if (state?.ok) close(); }, [state, close]);
  return (
    <form {...sticky} action={formAction} className="space-y-3">
      {children(state)}
      {state?.error && <p role="alert" className="text-sm text-brand">{state.error}</p>}
    </form>
  );
}

