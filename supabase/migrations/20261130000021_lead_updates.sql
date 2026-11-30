-- Cronologia dei lead.
-- 1) Gli aggiornamenti automatici si possono eliminare (chi li ha generati, oppure owner/admin).
create policy activities_delete on activities for delete using (actor_id = auth.uid() or has_role('owner', 'admin'));
grant delete on activities to authenticated;

-- 2) I lead arrivati dai moduli Meta prendono la data di compilazione inviata da Meta (non quella di arrivo nel CRM).
--    Abbinamento per email o telefono del contatto; la data può solo andare indietro. Nessun dato viene cancellato.
alter table opportunities disable trigger user;
with meta as (
  select payload -> 'data' as data,
         case when payload ->> 'dateCreated' ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}' then (payload ->> 'dateCreated')::timestamptz end as filled_at
  from webhook_events where provider = 'meta_leads' and status = 'processed'
), dated as (
  select o.id, max(m.filled_at) as filled_at
  from opportunities o
  join contacts c on c.id = o.contact_id
  join meta m on m.filled_at <= o.created_at + interval '5 minutes'
    and exists (select 1 from jsonb_each_text(case when jsonb_typeof(m.data) = 'object' then m.data else '{}'::jsonb end) v
                where lower(btrim(v.value)) = c.email_norm or normalize_phone(v.value) = c.phone_norm)
  where o.booking_id is null and o.created_by is null
  group by o.id
)
update opportunities o set created_at = d.filled_at
from dated d where o.id = d.id and d.filled_at < o.created_at;
alter table opportunities enable trigger user;
