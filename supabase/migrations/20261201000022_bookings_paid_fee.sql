-- 1) Gli aggiornamenti automatici si possono anche modificare (chi li ha generati, oppure owner/admin).
create policy activities_update on activities for update using (actor_id = auth.uid() or has_role('owner', 'admin'))
  with check (actor_id = auth.uid() or has_role('owner', 'admin'));
grant update on activities to authenticated;

-- 2) Compenso marketing calcolato sull'incassato IVA esclusa.
alter table organization_settings alter column marketing_fee_on set default 'net';
update organization_settings set marketing_fee_on = 'net';

-- 3) Gli importi arrivati dalla piattaforma di prenotazione sono già incassati.
--    La replica nei pagamenti si riattiva solo se non ci sono incassi Stripe (altrimenti si conterebbero due volte).
update organization_settings set import_platform_payments = true where not exists (select 1 from payments where source = 'stripe');

-- Quanto già registrato a mano per quella prenotazione non va contato di nuovo.
with manual as (
  select booking_id, sum(case when kind = 'refund' then -amount_cents else amount_cents end) as net
  from payments where source = 'manual' and booking_id is not null group by booking_id
)
update bookings b set
  paid_cents = least(b.total_cents, greatest(0, b.total_cents - coalesce((select net from manual m where m.booking_id = b.id), 0)))::int,
  payment_status = 'paid'
where b.source <> 'manual' and not b.is_test and b.status <> 'cancelled' and b.paid_cents = 0 and b.total_cents > 0;

-- Incassi mancanti nel registro (uno per prenotazione, solo la differenza).
insert into payments (kind, contact_id, booking_id, amount_cents, vat_rate, method, paid_at, reference, source, external_id, recorded_by)
select 'payment', b.contact_id, b.id, (b.paid_cents - coalesce(r.sum, 0))::int, 22, 'other', coalesce(b.last_event_at, b.created_at),
       'Prenotazione online' || coalesce(' #' || b.booking_number, ''), 'booking_platform', b.external_id || '#' || b.paid_cents, null
from bookings b
left join (select booking_id, sum(amount_cents) as sum from payments where source = 'booking_platform' and kind = 'payment' group by booking_id) r on r.booking_id = b.id
where b.source <> 'manual' and not b.is_test and b.status <> 'cancelled' and b.paid_cents > coalesce(r.sum, 0)
  and (select import_platform_payments from organization_settings limit 1)
on conflict do nothing;
