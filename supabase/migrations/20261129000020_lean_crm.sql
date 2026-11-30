-- CRM "lean": dati mancanti per il lavoro quotidiano (canale, luogo, catering, compenso marketing, compleanni, email).
-- Solo aggiunte: nessun dato esistente viene cancellato.

-- ---------------------------------------------------------------- lead / eventi
alter table opportunities
  add column channel text check (channel in ('meta_form', 'phone', 'email', 'instagram_dm', 'whatsapp', 'website', 'walk_in', 'other')),
  add column location text,                         -- vuoto = in sede
  add column catering_mode text not null default 'none' check (catering_mode in ('none', 'included', 'separate')),
  add column catering_cents int check (catering_cents is null or catering_cents >= 0), -- IVA inclusa
  add column marketing_fee boolean;                 -- null = automatico in base all'origine

alter table contacts
  add column birthday date,
  add column marketing_fee boolean;

alter table opportunities disable trigger user;
update opportunities set channel = 'meta_form' where source = 'meta_ads' and channel is null and booking_id is null;
alter table opportunities enable trigger user;

-- I lead Meta (webhook) arrivano senza canale: è il modulo Meta.
create function opportunity_default_channel() returns trigger language plpgsql as $$
begin
  if new.channel is null and new.booking_id is null and new.source in ('meta_ads', 'meta_lead_ads') then new.channel := 'meta_form'; end if;
  return new;
end $$;
create trigger opportunities_default_channel before insert on opportunities for each row execute function opportunity_default_channel();

-- ---------------------------------------------------------------- compenso marketing
alter table organization_settings
  add column marketing_fee_percent numeric(5, 2) not null default 20 check (marketing_fee_percent between 0 and 100),
  add column marketing_fee_on text not null default 'gross' check (marketing_fee_on in ('gross', 'net')),
  add column marketing_fee_catering boolean not null default true;

alter table expense_categories add column role text check (role in ('marketing_fee'));
insert into expense_categories (name, kind) select n, 'variable'
  from unnest(array['Compenso marketing', 'Content team', 'Trasporto', 'Pubblicità', 'Catering']) n
  where not exists (select 1 from expense_categories c where lower(c.name) = lower(n));
update expense_categories set role = 'marketing_fee' where lower(name) = 'compenso marketing';

-- La spesa pubblicitaria registrata a parte diventa una spesa come le altre (la tabella resta come archivio).
insert into expenses (spent_on, supplier, category_id, description, net_cents, vat_cents, payment_status, notes, created_by)
select m.period_start, initcap(m.platform), (select id from expense_categories where lower(name) = 'pubblicità'),
       coalesce(m.campaign, 'Pubblicità'), m.amount_cents, 0, 'paid', m.notes, m.created_by
from marketing_spend m;

-- ---------------------------------------------------------------- email di marketing
create table email_campaigns (
  id uuid primary key default gen_random_uuid(),
  subject text not null check (btrim(subject) <> ''),
  body text not null check (btrim(body) <> ''),
  audience text not null,
  recipients integer not null default 0,
  failed integer not null default 0,
  created_by uuid references profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
alter table email_campaigns enable row level security;
create policy email_campaigns_all on email_campaigns for all using (has_role('owner', 'admin', 'marketing')) with check (has_role('owner', 'admin', 'marketing'));
grant select, insert, update, delete on email_campaigns to authenticated;
