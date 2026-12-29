-- Each category may set a minimum number of entries (below it the category is dissolved; shown to players) and list its
-- benchmark players (the reference players for a level category, one per line; shown to players).
alter table asa.categories add column if not exists min_entries int check (min_entries is null or min_entries between 2 and 256);
alter table asa.categories add column if not exists benchmark text not null default '';

-- p_id null = new category. Once a draw exists only the name, notes, sort and benchmark players can change.
create or replace function asa.save_category(p_tournament uuid, p_id uuid, p jsonb, p_version int default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare c asa.categories; id uuid; held int;
begin
  perform asa._need_manager(p_tournament);
  if p ? 'rules' and not public.is_staff(array['admin', 'coach']) then
    raise exception 'Only the administrator can change scoring rules.' using errcode = 'PT403';
  end if;
  if p_id is null then
    insert into asa.categories (tournament_id, name, discipline, gender, level, min_age, max_age, capacity, format, group_count, advance, rules, requirements, sort,
                                min_entries, benchmark)
    values (p_tournament, coalesce(p ->> 'name', ''), coalesce(p ->> 'discipline', ''), coalesce(p ->> 'gender', 'open'), coalesce(p ->> 'level', 'open'),
            (p ->> 'min_age')::int, (p ->> 'max_age')::int, coalesce((p ->> 'capacity')::int, 16), coalesce(p ->> 'format', 'single_elimination'),
            coalesce((p ->> 'group_count')::int, 2), coalesce((p ->> 'advance')::int, 2),
            p -> 'rules', coalesce(p ->> 'requirements', ''), coalesce((p ->> 'sort')::int, 0),
            (p ->> 'min_entries')::int, btrim(coalesce(p ->> 'benchmark', '')))
    returning categories.id into id;
    perform asa._log(p_tournament, null, 'category_created', null, p, '');
    return id;
  end if;
  select * into c from asa.categories where categories.id = p_id and tournament_id = p_tournament for update;
  if not found then raise exception 'That category was not found.'; end if;
  perform asa._check_version(c.version, p_version);
  if c.draw_status <> 'none' and exists (select 1 from jsonb_object_keys(p) k where k not in ('name', 'requirements', 'sort', 'benchmark')) then
    raise exception 'The draw is already made, so only the name, notes and benchmark players can change.';
  end if;
  if p ? 'capacity' then
    select count(*) into held from asa.entries where category_id = p_id and status in ('pending', 'approved');
    if (p ->> 'capacity')::int < held then raise exception 'There are already % registrations holding a place.', held; end if;
  end if;
  if coalesce((p ->> 'min_entries')::int, 0) > coalesce((p ->> 'capacity')::int, c.capacity) then
    raise exception 'The minimum cannot be more than the number of places.';
  end if;
  if (p ? 'discipline' or p ? 'gender' or p ? 'min_age' or p ? 'max_age')
     and exists (select 1 from asa.entries where category_id = p_id and status in ('pending', 'approved', 'waitlisted')) then
    raise exception 'Players have already registered, so the category type and ages cannot change.';
  end if;
  update asa.categories set
    name = coalesce(p ->> 'name', name), discipline = coalesce(p ->> 'discipline', discipline), gender = coalesce(p ->> 'gender', gender),
    level = coalesce(p ->> 'level', level),
    min_age = case when p ? 'min_age' then (p ->> 'min_age')::int else min_age end,
    max_age = case when p ? 'max_age' then (p ->> 'max_age')::int else max_age end,
    capacity = coalesce((p ->> 'capacity')::int, capacity), format = coalesce(p ->> 'format', format),
    group_count = coalesce((p ->> 'group_count')::int, group_count), advance = coalesce((p ->> 'advance')::int, advance),
    rules = case when p ? 'rules' then p -> 'rules' else rules end,
    requirements = coalesce(p ->> 'requirements', requirements), sort = coalesce((p ->> 'sort')::int, sort),
    min_entries = case when p ? 'min_entries' then (p ->> 'min_entries')::int else min_entries end,
    benchmark = case when p ? 'benchmark' then btrim(coalesce(p ->> 'benchmark', '')) else benchmark end,
    version = version + 1
  where categories.id = p_id;
  perform asa._log(p_tournament, null, 'category_updated', to_jsonb(c), p, '');
  return p_id;
end $$;
