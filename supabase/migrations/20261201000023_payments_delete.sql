-- Un incasso inserito per errore si può eliminare (owner/admin, solo quelli registrati a mano).
-- Resta traccia dell'eliminazione nel registro di controllo. Piattaforma e Stripe si correggono con lo storno.
create policy payments_delete on payments for delete using (has_role('owner', 'admin') and source = 'manual');
grant delete on payments to authenticated;
