-- Hvem kjører og henter: valgfritt på avtaler. Personen må være med i området avtalen ligger i,
-- og får påminnelsen sammen med de andre.
alter table items
  add column driver_profile_id uuid references profiles (id) on delete set null,
  add column pickup_profile_id uuid references profiles (id) on delete set null;

create or replace function items_drive_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.driver_profile_id is null and new.pickup_profile_id is null then
    return new;
  end if;
  -- Flyttes avtalen til et annet område, fjernes de som ikke er med der (i stedet for å stoppe flyttingen)
  if tg_op = 'UPDATE' and new.workspace_id is distinct from old.workspace_id then
    if not exists (select 1 from memberships m where m.workspace_id = new.workspace_id and m.profile_id = new.driver_profile_id) then new.driver_profile_id := null; end if;
    if not exists (select 1 from memberships m where m.workspace_id = new.workspace_id and m.profile_id = new.pickup_profile_id) then new.pickup_profile_id := null; end if;
  end if;
  if new.kind <> 'appointment' then
    raise exception 'Bare avtaler kan ha kjøring og henting';
  end if;
  if (new.driver_profile_id is not null and not exists (select 1 from memberships m where m.workspace_id = new.workspace_id and m.profile_id = new.driver_profile_id))
     or (new.pickup_profile_id is not null and not exists (select 1 from memberships m where m.workspace_id = new.workspace_id and m.profile_id = new.pickup_profile_id)) then
    raise exception 'Den som kjører eller henter må være med der avtalen ligger';
  end if;
  return new;
end $$;
create trigger items_drive_check before insert or update on items for each row execute function items_drive_check();
revoke execute on function items_drive_check() from public, anon, authenticated;

create or replace function claim_due_reminders(p_now timestamptz default now())
returns table (item_id uuid, profile_id uuid, kind item_kind, title text, starts_at timestamptz, ends_at timestamptz, all_day boolean, due_date date, location text)
language sql security definer set search_path = public as $$
  with due as (
    update items i set reminded_at = p_now
    where i.remind_at <= p_now
      and i.remind_at > p_now - interval '2 hours'
      and i.reminded_at is null
      and i.status not in ('done', 'cancelled')
    returning i.id, i.workspace_id, i.created_by_profile_id, i.driver_profile_id, i.pickup_profile_id, i.kind, i.title, i.starts_at, i.ends_at, i.all_day, i.due_date, i.location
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
    union
    select d.id, d.driver_profile_id from due d where d.driver_profile_id is not null
    union
    select d.id, d.pickup_profile_id from due d where d.pickup_profile_id is not null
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
