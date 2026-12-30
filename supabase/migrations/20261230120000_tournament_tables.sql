-- Every category's group tables and podium in ONE call (the tournament page used to make about two calls per category).
-- Runs with the visitor's own rights (not security definer), so the public still only sees published draws, exactly
-- like asa.standings and asa.podium. Rows: a table row has `standings` (podium null); a podium row has `podium`.
create or replace function asa.tournament_tables(p_tournament uuid)
returns table (category_id uuid, group_no int, standings jsonb, podium jsonb)
language sql stable set search_path = '' as $$
  select c.id, g.grp,
         (select coalesce(jsonb_agg(to_jsonb(s) order by s.rank), '[]'::jsonb) from asa.standings(c.id, g.grp) s),
         null::jsonb
  from asa.categories c
  cross join lateral (
    select generate_series(1, c.group_count) as grp where c.format = 'groups_knockout'
    union all select null::int where c.format = 'round_robin') g
  where c.tournament_id = p_tournament and exists (select 1 from asa.matches m where m.category_id = c.id and m.kind = 'group')
  union all
  select c.id, null::int, null::jsonb, (select coalesce(jsonb_agg(to_jsonb(p) order by p.place), '[]'::jsonb) from asa.podium(c.id) p)
  from asa.categories c where c.tournament_id = p_tournament;
$$;
revoke all on function asa.tournament_tables(uuid) from public;
grant execute on function asa.tournament_tables(uuid) to anon, authenticated, service_role;
