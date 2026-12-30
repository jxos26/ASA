-- My matches, Finished tab: the matches the signed-in umpire was given that ended in the last 3 days. Read only.
create or replace function asa.my_finished_matches()
returns table (match_id uuid, tournament text, category text, kind text, group_no int, round int, match_no int, court text,
               scheduled_at timestamptz, finished_at timestamptz, games jsonb, outcome text, winner_slot smallint, side1 text, side2 text)
language sql stable security definer set search_path = '' as $$
  select m.id, t.name, c.name, m.kind, m.group_no, m.round, m.position, m.court, m.scheduled_at, m.finished_at, m.games, m.outcome, m.winner_slot,
         e1.label, e2.label
  from asa.matches m join asa.categories c on c.id = m.category_id join asa.tournaments t on t.id = c.tournament_id
  left join asa.entries e1 on e1.id = m.entry1_id left join asa.entries e2 on e2.id = m.entry2_id
  where m.umpire_id = (select auth.uid()) and public.is_staff() and m.status = 'finished' and m.archived_at is null
    and t.status <> 'cancelled' and m.finished_at > now() - interval '3 days'
  order by m.finished_at desc
  limit 50;
$$;
revoke all on function asa.my_finished_matches() from public, anon, authenticated;
grant execute on function asa.my_finished_matches() to authenticated, service_role;
