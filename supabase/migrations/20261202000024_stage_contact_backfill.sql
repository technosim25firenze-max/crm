-- Spostare una scheda in "Chiamato" o "Messaggio inviato" vale come contatto: recupera gli spostamenti già fatti.
-- Trigger spenti: è una correzione, non deve toccare "aggiornato il" né la cronologia.
alter table opportunities disable trigger user;
update opportunities o set last_contact_at = greatest(o.last_contact_at, h.at)
  from (select h.opportunity_id, max(h.changed_at) as at
        from opportunity_stage_history h join pipeline_stages s on s.id = h.to_stage_id
        where h.from_stage_id is not null and s.name in ('Chiamato', 'Messaggio inviato')
        group by h.opportunity_id) h
  where o.id = h.opportunity_id;
alter table opportunities enable trigger user;

alter table contacts disable trigger user;
update contacts c set last_contact_at = greatest(c.last_contact_at, x.at)
  from (select o.contact_id, max(h.changed_at) as at
        from opportunity_stage_history h
        join pipeline_stages s on s.id = h.to_stage_id
        join opportunities o on o.id = h.opportunity_id
        where h.from_stage_id is not null and s.name in ('Chiamato', 'Messaggio inviato') and o.contact_id is not null
        group by o.contact_id) x
  where c.id = x.contact_id;
alter table contacts enable trigger user;
