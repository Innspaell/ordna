-- Rettelser etter kodegjennomgang 30.11.

-- 1) Hvem som laget en ting kan ikke endres av innloggede. «Medlem sletter bare egne» bygger på dette.
--    (Fremmednøkkelens «on delete set null» kjører som tabelleier og er fortsatt lov.)
create function keep_created_by() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.created_by_profile_id is distinct from old.created_by_profile_id
     and current_user in ('authenticated', 'anon') then
    raise exception 'Hvem som laget den, skaper kan ikke endres';
  end if;
  return new;
end $$;
revoke execute on function keep_created_by() from public, anon, authenticated;

create trigger projects_keep_created_by        before update on projects        for each row execute function keep_created_by();
create trigger items_keep_created_by           before update on items           for each row execute function keep_created_by();
create trigger checklist_items_keep_created_by before update on checklist_items for each row execute function keep_created_by();
create trigger item_series_keep_created_by     before update on item_series     for each row execute function keep_created_by();

-- 3) Når en ting bytter område via prosjektet (workspace_id settes av en trigger, ikke i SET-listen),
--    skal personer og serie følge med. Triggerne fyrer nå på enhver endring av området.
drop trigger items_people_follow on items;
create trigger items_people_follow
  after update on items
  for each row when (old.workspace_id is distinct from new.workspace_id)
  execute function items_people_follow();

drop trigger items_series_guard on items;
create trigger items_series_guard
  before insert or update on items
  for each row execute function items_series_guard();
