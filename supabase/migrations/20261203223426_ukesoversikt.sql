-- Ukesoversikt på søndag kl 18 (Oslo) som varsel: antall avtaler og frister neste uke, og hva som ligger i innboksen.
alter table profiles
  add column weekly_summary boolean not null default true,
  add column weekly_sent_on date;

-- Alle kan slå ukesoversikten av og på for seg selv; weekly_sent_on styres bare av serveren
grant update (weekly_summary) on profiles to authenticated;

create or replace function claim_weekly_summaries(p_now timestamptz default now())
returns table (profile_id uuid, appointments integer, tasks integer, inbox integer)
language plpgsql security definer set search_path = public as $$
declare
  local_ts timestamp := p_now at time zone 'Europe/Oslo';
  today    date := (p_now at time zone 'Europe/Oslo')::date;
  mon      date := today + 1;
  sun      date := today + 7;
  t_from   timestamptz := mon::timestamp at time zone 'Europe/Oslo';
  t_to     timestamptz := (sun + 1)::timestamp at time zone 'Europe/Oslo';
begin
  if extract(isodow from local_ts) <> 7 or local_ts::time < time '18:00' then
    return;
  end if;
  return query
  with picked as (
    update profiles p set weekly_sent_on = today
    where p.weekly_summary
      and p.weekly_sent_on is distinct from today
      and exists (select 1 from push_subscriptions s where s.profile_id = p.id)
    returning p.id, p.work_enabled
  ),
  mine as (
    select pk.id as pid, i.kind, i.starts_at, i.due_date, i.in_inbox, i.status
    from picked pk
    join memberships m on m.profile_id = pk.id
    join workspaces w on w.id = m.workspace_id and (w.kind <> 'work' or pk.work_enabled)
    join items i on i.workspace_id = w.id
  )
  select pk.id,
    (select count(*) from mine x where x.pid = pk.id and x.kind = 'appointment' and x.status <> 'cancelled' and x.starts_at >= t_from and x.starts_at < t_to)::integer,
    (select count(*) from mine x where x.pid = pk.id and x.kind = 'task' and x.status not in ('done', 'cancelled') and x.due_date between mon and sun)::integer,
    (select count(*) from mine x where x.pid = pk.id and x.in_inbox and x.status not in ('done', 'cancelled'))::integer
  from picked pk;
end;
$$;
revoke execute on function claim_weekly_summaries(timestamptz) from public, anon, authenticated;
grant execute on function claim_weekly_summaries(timestamptz) to service_role;

-- pg_net hører hjemme i skjemaet extensions (Supabase-råd). Bare i Supabase.
do $$
begin
  if exists (select 1 from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'pg_net' and n.nspname = 'public') then
    drop extension pg_net;
    create extension pg_net with schema extensions;
  end if;
end;
$$;
