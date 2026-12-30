-- Registered names and clubs: as before for everyone on public tournaments, and now also for the staff of a tournament
-- (organizers and umpires) while it is hidden (e.g. the practice copy), so the umpire can announce players with their club.
create or replace function asa.public_entries(p_tournament uuid)
returns table (entry_id uuid, category_id uuid, label text, clubs text, status text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select e.id, e.category_id, e.label,
         concat_ws(' / ', nullif(nullif(btrim(p1.club), ''), 'None'), nullif(nullif(btrim(p2.club), ''), 'None')),
         e.status, e.created_at
  from asa.entries e
  join asa.categories c on c.id = e.category_id
  join asa.tournaments t on t.id = c.tournament_id
  join asa.players p1 on p1.id = e.player1_id
  left join asa.players p2 on p2.id = e.player2_id
  where t.id = p_tournament and ((t.is_public and t.status <> 'draft') or asa.can_see(t.id))
    and e.status in ('pending', 'approved', 'waitlisted')
  order by c.sort, c.name, e.created_at;
$$;
revoke all on function asa.public_entries(uuid) from public;
grant execute on function asa.public_entries(uuid) to anon, authenticated, service_role;

-- An umpire's list never shows matches from a cancelled tournament (scoring them is refused anyway: asa._match).
create or replace function asa.my_matches()
returns table (match_id uuid, tournament text, category text, kind text, group_no int, round int, match_no int, court text, scheduled_at timestamptz,
               status text, games jsonb, version int, side1 text, side2 text, rules jsonb, started_at timestamptz, serve jsonb, discipline text)
language sql stable security definer set search_path = '' as $$
  select m.id, t.name, c.name, m.kind, m.group_no, m.round, m.position, m.court, m.scheduled_at, m.status, m.games, m.version,
         e1.label, e2.label, coalesce(c.rules, t.rules), m.started_at, m.serve, c.discipline
  from asa.matches m join asa.categories c on c.id = m.category_id join asa.tournaments t on t.id = c.tournament_id
  left join asa.entries e1 on e1.id = m.entry1_id left join asa.entries e2 on e2.id = m.entry2_id
  where m.umpire_id = (select auth.uid()) and public.is_staff() and m.status in ('ready', 'in_progress') and m.archived_at is null
    and t.status <> 'cancelled'
    and (m.kind = 'extra' or c.draw_status = 'published')
  order by m.scheduled_at nulls last, m.round, m.position;
$$;
revoke all on function asa.my_matches() from public, anon, authenticated;
grant execute on function asa.my_matches() to authenticated, service_role;
