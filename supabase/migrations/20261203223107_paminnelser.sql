-- Påminnelser med web-push.
-- remind_minutes: minutter før start (avtale) eller før fristdagen kl 00 Oslo (oppgave).
--   Oppgave «på dagen kl 08» = -480, «dagen før kl 18» = 360.
-- remind_at regnes av databasen. reminded_at settes når varselet er sendt, og nullstilles når tiden endres.

alter table items
  add column remind_minutes integer check (remind_minutes between -1440 and 20160),
  add column remind_at      timestamptz,
  add column reminded_at    timestamptz;

create index items_remind_due on items (remind_at) where reminded_at is null and remind_at is not null;

create or replace function items_remind_at() returns trigger
language plpgsql set search_path = public as $$
declare
  anchor timestamptz;
begin
  anchor := case
    when new.kind = 'appointment' then new.starts_at
    when new.kind = 'task' and new.due_date is not null then (new.due_date::timestamp at time zone 'Europe/Oslo')
  end;
  new.remind_at := case when new.remind_minutes is null or anchor is null then null
                        else anchor - make_interval(mins => new.remind_minutes) end;
  if tg_op = 'UPDATE' and new.remind_at is distinct from old.remind_at then
    new.reminded_at := null;
  end if;
  return new;
end;
$$;

create trigger items_remind_at before insert or update on items
  for each row execute function items_remind_at();
revoke execute on function items_remind_at() from public, anon, authenticated;

-- Varsel-abonnementer: én rad per enhet (nettleser) per person.
create table push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null default current_profile_id() references profiles (id) on delete cascade,
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  created_at  timestamptz not null default now()
);
alter table push_subscriptions enable row level security;
revoke all on push_subscriptions from anon, authenticated;
grant select, insert, delete on push_subscriptions to authenticated;
grant all on push_subscriptions to service_role;
create policy push_own_select on push_subscriptions for select to authenticated using (profile_id = current_profile_id());
create policy push_own_insert on push_subscriptions for insert to authenticated with check (profile_id = current_profile_id());
create policy push_own_delete on push_subscriptions for delete to authenticated using (profile_id = current_profile_id());

-- Nøkler som bare serveren skal se (VAPID, hemmelighet for 5-minutters jobben).
create table app_secrets (
  key   text primary key,
  value text not null
);
alter table app_secrets enable row level security;
revoke all on app_secrets from anon, authenticated;
grant all on app_secrets to service_role;

insert into app_secrets (key, value)
values ('cron_secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (key) do nothing;

-- Påminnelser som skal sendes nå: merkes som sendt og gis tilbake med mottakere.
-- Mottakere: personene på tingen; ellers alle i familien (Familie); ellers den som laget den.
-- Jobb går ikke til noen som har jobb av. Mer enn 2 timer for sent sendes ikke.
create or replace function claim_due_reminders(p_now timestamptz default now())
returns table (item_id uuid, profile_id uuid, kind item_kind, title text, starts_at timestamptz, ends_at timestamptz, all_day boolean, due_date date, location text)
language sql security definer set search_path = public as $$
  with due as (
    update items i set reminded_at = p_now
    where i.remind_at <= p_now
      and i.remind_at > p_now - interval '2 hours'
      and i.reminded_at is null
      and i.status not in ('done', 'cancelled')
    returning i.id, i.workspace_id, i.created_by_profile_id, i.kind, i.title, i.starts_at, i.ends_at, i.all_day, i.due_date, i.location
  ),
  recipients as (
    select d.id, ip.profile_id from due d join item_people ip on ip.item_id = d.id
    union
    select d.id, m.profile_id from due d
      join workspaces w on w.id = d.workspace_id and w.kind = 'family'
      join memberships m on m.workspace_id = d.workspace_id
      where not exists (select 1 from item_people x where x.item_id = d.id)
    union
    select d.id, coalesce(d.created_by_profile_id, w.owner_profile_id) from due d
      join workspaces w on w.id = d.workspace_id and w.kind <> 'family'
      where not exists (select 1 from item_people x where x.item_id = d.id)
  )
  select d.id, r.profile_id, d.kind, d.title, d.starts_at, d.ends_at, d.all_day, d.due_date, d.location
  from due d
  join recipients r on r.id = d.id
  join profiles p on p.id = r.profile_id
  join workspaces w on w.id = d.workspace_id
  where r.profile_id is not null and (w.kind <> 'work' or p.work_enabled);
$$;
revoke execute on function claim_due_reminders(timestamptz) from public, anon, authenticated;
grant execute on function claim_due_reminders(timestamptz) to service_role;

-- Hvert 5. minutt: be appen sende det som er klart. Bare i Supabase (testene har ikke pg_cron).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_cron;
    create extension if not exists pg_net;
    perform cron.schedule(
      'ordna-paminnelser',
      '*/5 * * * *',
      $job$
        select net.http_post(
          url := 'https://ordna-eta.vercel.app/api/paminnelser',
          headers := jsonb_build_object('Content-Type', 'application/json', 'x-ordna-cron', (select value from public.app_secrets where key = 'cron_secret')),
          body := '{}'::jsonb
        );
      $job$
    );
  end if;
end;
$$;
