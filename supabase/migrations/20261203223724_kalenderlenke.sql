-- Ordna i iPhone-kalenderen: en hemmelig lenke per person som kalenderen abonnerer på (ICS).
-- Lenken gir det samme som appen: egne og familiens avtaler, og andres jobb/private bare som opptatt.

create table calendar_feeds (
  profile_id uuid primary key references profiles (id) on delete cascade,
  token      text not null unique,
  created_at timestamptz not null default now()
);
alter table calendar_feeds enable row level security;
revoke all on calendar_feeds from anon, authenticated;
grant select, delete on calendar_feeds to authenticated;
grant all on calendar_feeds to service_role;
create policy calendar_feeds_own_select on calendar_feeds for select to authenticated using (profile_id = current_profile_id());
create policy calendar_feeds_own_delete on calendar_feeds for delete to authenticated using (profile_id = current_profile_id());

-- Lager eller bytter din lenke. Den gamle slutter å virke.
create or replace function reset_calendar_feed() returns text
language plpgsql security definer set search_path = public as $$
declare
  me  uuid := current_profile_id();
  tok text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if me is null then raise exception 'Ikke logget inn'; end if;
  insert into calendar_feeds (profile_id, token) values (me, tok)
    on conflict (profile_id) do update set token = excluded.token, created_at = now();
  return tok;
end $$;
revoke all on function reset_calendar_feed() from public, anon;
grant execute on function reset_calendar_feed() to authenticated;

-- Innholdet i lenken (bare serveren): 30 dager bakover og et år fremover.
create or replace function calendar_feed(p_token text)
returns table (id text, title text, starts_at timestamptz, ends_at timestamptz, all_day boolean, location text, notes text,
               status item_status, updated_at timestamptz, busy text, who text)
language plpgsql stable security definer set search_path = public as $$
declare
  me     uuid;
  p_from timestamptz := now() - interval '30 days';
  p_to   timestamptz := now() + interval '400 days';
begin
  select f.profile_id into me from calendar_feeds f where f.token = p_token;
  if me is null then return; end if;
  return query
    -- Egne og familiens avtaler
    select i.id::text, i.title, i.starts_at, i.ends_at, i.all_day, i.location, i.notes, i.status, i.updated_at, null::text,
           (select string_agg(pp.display_name, ', ' order by pp.display_name) from item_people ip join profiles pp on pp.id = ip.profile_id where ip.item_id = i.id)
      from items i
      join memberships m on m.workspace_id = i.workspace_id and m.profile_id = me
      join workspaces w on w.id = i.workspace_id
      join profiles meP on meP.id = me
     where i.kind = 'appointment' and i.starts_at is not null
       and i.starts_at < p_to and coalesce(i.ends_at, i.starts_at + interval '1 day') > p_from
       and (w.kind <> 'work' or meP.work_enabled)
    union all
    -- Andres jobb og private avtaler: bare hvem og når (samme regel som family_busy)
    select 'busy-' || i.id::text, case when w.kind = 'work' then 'Jobb' else 'Opptatt' end, i.starts_at, i.ends_at, i.all_day, null, null, i.status, i.updated_at,
           w.kind::text, p.display_name
      from items i
      join workspaces w on w.id = i.workspace_id and w.kind in ('private', 'work')
      join memberships m on m.workspace_id = w.id and m.role = 'owner'
      join profiles p on p.id = m.profile_id
     where i.kind = 'appointment' and i.status <> 'cancelled' and i.starts_at is not null
       and i.starts_at < p_to and coalesce(i.ends_at, i.starts_at + interval '1 day') > p_from
       and m.profile_id <> me
       and (w.kind = 'private' or p.work_enabled)
       and not exists (select 1 from memberships x where x.workspace_id = w.id and x.profile_id = me)
       and exists (select 1 from memberships a join memberships b on b.workspace_id = a.workspace_id
                     join workspaces fw on fw.id = a.workspace_id and fw.kind = 'family'
                    where a.profile_id = me and b.profile_id = m.profile_id);
end $$;
revoke all on function calendar_feed(text) from public, anon, authenticated;
grant execute on function calendar_feed(text) to service_role;
