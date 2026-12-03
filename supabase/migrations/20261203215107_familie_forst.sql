-- Familie først: jobb slås på per person, familien ser andres jobb og private avtaler som opptatt,
-- og en oppslagstavle (tavla) i Familie med bilder.

-- ── Jobb per person ─────────────────────────────────────────────
alter table profiles add column work_enabled boolean not null default false;
-- De som allerede bruker Jobb beholder den
update profiles p set work_enabled = true
 where p.managed_by_profile_id is null
   and exists (select 1 from items i join memberships m on m.workspace_id = i.workspace_id and m.role = 'owner'
               join workspaces w on w.id = i.workspace_id and w.kind = 'work' where m.profile_id = p.id);

-- Slås av og på av den som administrerer familien (eier/admin), bare for voksne i samme familie.
create function set_work_enabled(p_profile uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from memberships a
      join memberships b on b.workspace_id = a.workspace_id
      join workspaces w on w.id = a.workspace_id and w.kind = 'family'
     where a.profile_id = current_profile_id() and a.role in ('owner', 'admin') and b.profile_id = p_profile
  ) then
    raise exception 'Bare den som administrerer familien kan endre dette';
  end if;
  if exists (select 1 from profiles where id = p_profile and managed_by_profile_id is not null) then
    raise exception 'Barn kan ikke ha jobb';
  end if;
  update profiles set work_enabled = p_on where id = p_profile;
end $$;
revoke all on function set_work_enabled(uuid, boolean) from public, anon;
grant execute on function set_work_enabled(uuid, boolean) to authenticated;

-- ── Opptatt: andres jobb og private avtaler, bare tidspunkt ──────
-- Gir ut hvem og når, aldri tittel, sted eller id. Bare for folk du deler en familie med,
-- bare avtaler i områder du selv ikke er med i, og jobb bare når den er slått på.
create function family_busy(p_from timestamptz, p_to timestamptz)
returns table (profile_id uuid, starts_at timestamptz, ends_at timestamptz, all_day boolean, kind text)
language plpgsql stable security definer set search_path = public as $$
declare me uuid := current_profile_id();
begin
  if me is null then raise exception 'Ikke logget inn'; end if;
  if p_to - p_from > interval '62 days' then raise exception 'For langt tidsrom'; end if;
  return query
    select m.profile_id, i.starts_at, i.ends_at, i.all_day, w.kind::text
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
revoke all on function family_busy(timestamptz, timestamptz) from public, anon;
grant execute on function family_busy(timestamptz, timestamptz) to authenticated;

-- ── Tavla ────────────────────────────────────────────────────────
create type board_kind as enum ('message', 'info', 'image');

create table board_posts (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces (id) on delete cascade,
  kind         board_kind not null default 'message',
  label        text check (label is null or length(label) <= 80),   -- fast info: «Wifi», «SFO»
  body         text not null check (btrim(body) <> '' and length(body) <= 2000),
  image_path   text,                                                -- i lagringen «tavle»: <familie-id>/<fil>
  tagged       uuid[] not null default '{}',                        -- merket med navn (alle ser likevel)
  expires_on   date,                                                -- siste dag den vises; tom = til den fjernes
  created_by_profile_id uuid references profiles (id) on delete set null default current_profile_id(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index board_posts_workspace_idx on board_posts (workspace_id, created_at desc);

create function board_posts_before_write() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from workspaces where id = new.workspace_id and kind = 'family') then
    raise exception 'Tavla finnes bare i Familie';
  end if;
  if exists (select 1 from unnest(new.tagged) t
              where not exists (select 1 from memberships m where m.workspace_id = new.workspace_id and m.profile_id = t)) then
    raise exception 'En av de merkede er ikke med i familien';
  end if;
  if new.image_path is not null and new.image_path not like new.workspace_id::text || '/%' then
    raise exception 'Bildet må ligge i familiens mappe';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger board_posts_before_write before insert or update on board_posts
  for each row execute function board_posts_before_write();
create trigger board_posts_keep_created_by before update on board_posts
  for each row execute function keep_created_by();
revoke execute on function board_posts_before_write() from public, anon, authenticated;

alter table board_posts enable row level security;
create policy board_posts_select on board_posts for select to authenticated using (is_member(workspace_id));
create policy board_posts_insert on board_posts for insert to authenticated
  with check (is_member(workspace_id, 'member') and created_by_profile_id is not distinct from current_profile_id());
create policy board_posts_update on board_posts for update to authenticated
  using (is_member(workspace_id, 'admin') or (is_member(workspace_id, 'member') and created_by_profile_id = current_profile_id()))
  with check (is_member(workspace_id, 'member'));
create policy board_posts_delete on board_posts for delete to authenticated
  using (is_member(workspace_id, 'admin') or (is_member(workspace_id, 'member') and created_by_profile_id = current_profile_id()));
revoke all on board_posts from anon, authenticated;
grant select, insert, update, delete on board_posts to authenticated;

-- Bilder: egen lagring «tavle», én mappe per familie (mappenavn = familiens id). Høyst 5 MB, bare bilder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tavle', 'tavle', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/gif'])
on conflict (id) do nothing;

create function tavle_folder_ws(name text) returns uuid
language sql immutable set search_path = public as $$
  select case when (storage.foldername(name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then ((storage.foldername(name))[1])::uuid end;
$$;
grant execute on function tavle_folder_ws(text) to authenticated;

create policy tavle_select on storage.objects for select to authenticated
  using (bucket_id = 'tavle' and is_member(tavle_folder_ws(name)));
create policy tavle_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'tavle' and is_member(tavle_folder_ws(name), 'member')
              and exists (select 1 from workspaces w where w.id = tavle_folder_ws(objects.name) and w.kind = 'family'));
create policy tavle_delete on storage.objects for delete to authenticated
  using (bucket_id = 'tavle' and is_member(tavle_folder_ws(name), 'member'));
