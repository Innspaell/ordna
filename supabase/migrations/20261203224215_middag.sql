-- Middagsplan og oppskrifter i Familie. Ingrediensene kan sendes til handlelista.

create table recipes (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces (id) on delete cascade,
  title        text not null check (btrim(title) <> '' and length(title) <= 200),
  ingredients  text[] not null default '{}' check (cardinality(ingredients) <= 60),
  servings     integer not null default 4 check (servings between 1 and 30),
  instructions text check (instructions is null or length(instructions) <= 10000),
  created_by_profile_id uuid references profiles (id) on delete set null default current_profile_id(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index recipes_workspace_idx on recipes (workspace_id, title);

create table meals (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces (id) on delete cascade,
  date         date not null,
  title        text not null check (btrim(title) <> '' and length(title) <= 200),
  recipe_id    uuid references recipes (id) on delete set null,
  created_by_profile_id uuid references profiles (id) on delete set null default current_profile_id(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (workspace_id, date)
);

create function meals_recipes_before_write() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from workspaces where id = new.workspace_id and kind = 'family') then
    raise exception 'Middag og oppskrifter hører til Familie';
  end if;
  if tg_table_name = 'meals' then
    if (to_jsonb(new) ->> 'recipe_id') is not null
       and not exists (select 1 from recipes r where r.id = (to_jsonb(new) ->> 'recipe_id')::uuid and r.workspace_id = new.workspace_id) then
      raise exception 'Oppskriften hører til en annen familie';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger recipes_before_write before insert or update on recipes for each row execute function meals_recipes_before_write();
create trigger meals_before_write before insert or update on meals for each row execute function meals_recipes_before_write();
create trigger recipes_keep_created_by before update on recipes for each row execute function keep_created_by();
create trigger meals_keep_created_by before update on meals for each row execute function keep_created_by();
revoke execute on function meals_recipes_before_write() from public, anon, authenticated;

alter table recipes enable row level security;
alter table meals enable row level security;
revoke all on recipes, meals from anon, authenticated;
grant select, insert, update, delete on recipes, meals to authenticated;

-- Alle i familien (også barn) kan planlegge middag og skrive oppskrifter
create policy recipes_select on recipes for select to authenticated using (is_member(workspace_id));
create policy recipes_insert on recipes for insert to authenticated
  with check (is_member(workspace_id, 'member') and created_by_profile_id is not distinct from current_profile_id());
create policy recipes_update on recipes for update to authenticated using (is_member(workspace_id, 'member')) with check (is_member(workspace_id, 'member'));
create policy recipes_delete on recipes for delete to authenticated using (is_member(workspace_id, 'member'));

create policy meals_select on meals for select to authenticated using (is_member(workspace_id));
create policy meals_insert on meals for insert to authenticated
  with check (is_member(workspace_id, 'member') and created_by_profile_id is not distinct from current_profile_id());
create policy meals_update on meals for update to authenticated using (is_member(workspace_id, 'member')) with check (is_member(workspace_id, 'member'));
create policy meals_delete on meals for delete to authenticated using (is_member(workspace_id, 'member'));
