-- The staff dashboard: one row per active tournament the signed-in person runs (admin and coach: all of them), with
-- what needs doing (registrations to decide, unpaid entries, open petitions, matches without an umpire or running late)
-- and progress. Read only.
create or replace function asa.staff_dashboard()
returns table (tournament_id uuid, name text, slug text, status text, is_public boolean, starts_on date, ends_on date,
               reg_closes_at timestamptz, petition_closes_at timestamptz, is_today boolean,
               to_decide int, approved int, waitlisted int, unpaid int, petitions_open int,
               matches int, finished int, live int, no_umpire int, late int)
language sql stable security definer set search_path = '' as $$
  select t.id, t.name, t.slug, t.status, t.is_public, t.starts_on, t.ends_on, t.reg_closes_at, t.petition_closes_at,
         (now() at time zone 'Asia/Manila')::date between t.starts_on and coalesce(t.ends_on, t.starts_on),
         (select count(*)::int from asa.entries e join asa.categories c on c.id = e.category_id where c.tournament_id = t.id and e.status = 'pending'),
         (select count(*)::int from asa.entries e join asa.categories c on c.id = e.category_id where c.tournament_id = t.id and e.status = 'approved'),
         (select count(*)::int from asa.entries e join asa.categories c on c.id = e.category_id where c.tournament_id = t.id and e.status = 'waitlisted'),
         (select count(*)::int from asa.entries e join asa.categories c on c.id = e.category_id
           where c.tournament_id = t.id and e.status in ('pending', 'approved') and e.payment_status = 'unpaid'),
         (select count(*)::int from asa.petitions p where p.tournament_id = t.id and p.status = 'open'),
         count(m.id)::int,
         count(m.id) filter (where m.status = 'finished')::int,
         count(m.id) filter (where m.status = 'in_progress')::int,
         count(m.id) filter (where m.status = 'ready' and m.umpire_id is null and m.court is not null)::int,
         count(m.id) filter (where m.status = 'ready' and m.scheduled_at < now() - interval '10 minutes')::int
  from asa.tournaments t
  left join asa.categories c on c.tournament_id = t.id
  left join asa.matches m on m.category_id = c.id and m.archived_at is null and (c.draw_status = 'published' or m.kind = 'extra')
  where t.status not in ('completed', 'cancelled') and asa.can_manage(t.id)
  group by t.id
  order by t.starts_on nulls last;
$$;

-- registrations waiting for a decision, across the tournaments the signed-in person runs (the Registrations page)
create or replace function asa.entries_to_decide()
returns table (entry_id uuid, label text, category_id uuid, category_name text, tournament_id uuid, tournament_name text,
               payment_status text, has_payment_proof boolean, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select e.id, e.label, c.id, c.name, t.id, t.name, e.payment_status, e.payment_proof_path is not null, e.created_at
  from asa.entries e join asa.categories c on c.id = e.category_id join asa.tournaments t on t.id = c.tournament_id
  where e.status = 'pending' and t.status not in ('completed', 'cancelled') and asa.can_manage(t.id)
  order by e.created_at;
$$;

revoke all on function asa.staff_dashboard(), asa.entries_to_decide() from public, anon, authenticated;
grant execute on function asa.staff_dashboard(), asa.entries_to_decide() to authenticated, service_role;
