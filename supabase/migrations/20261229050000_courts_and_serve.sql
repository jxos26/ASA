-- Match day: how many courts the venue has (for the court boards and Match Control), and who is serving, saved with
-- every point so the TV boards can show it. Safe to run more than once.

alter table asa.tournaments add column if not exists court_count int not null default 10 check (court_count between 1 and 40);
-- {"games": [{"first": 1, "right": [0, 1], "rallies": "1121..."}]}: see src/lib/serve.ts
alter table asa.matches add column if not exists serve jsonb check (serve is null or jsonb_typeof(serve) = 'object');

-- the old version without the serve is replaced
drop function if exists asa.save_score(uuid, jsonb, int, boolean);
create or replace function asa.save_score(p_match uuid, p_games jsonb, p_version int, p_finish boolean default false, p_serve jsonb default null) returns int
language plpgsql security definer set search_path = '' as $$
declare mm asa.matches; c asa.categories; st jsonb; v int;
begin
  mm := asa._match(p_match);
  select * into c from asa.categories where id = mm.category_id;
  perform 1 from asa.tournaments where id = c.tournament_id for share;          -- waits for a scoring-rules change to finish
  if not (asa.can_manage(c.tournament_id) or (coalesce(mm.umpire_id = (select auth.uid()), false) and public.is_staff())) then
    raise exception 'Only the umpire assigned to this match or an organizer can score it.' using errcode = 'PT403';
  end if;
  if mm.kind <> 'extra' and c.draw_status <> 'published' then raise exception 'The draw is not published yet.'; end if;
  if mm.archived_at is not null then raise exception 'This match was removed.'; end if;
  if mm.status = 'finished' then raise exception 'This match is finished. An organizer can correct it, with a reason.'; end if;
  if mm.status not in ('ready', 'in_progress') then raise exception 'This match is still waiting for its players.'; end if;
  perform asa._check_version(mm.version, p_version);
  if p_serve is not null and (jsonb_typeof(p_serve) <> 'object' or length(p_serve::text) > 20000) then raise exception 'The serve record is not valid.'; end if;
  st := asa.match_state(p_games, asa._rules_of(mm.category_id));
  if not (st ->> 'ok')::boolean then raise exception '%', st ->> 'error'; end if;
  if p_serve is not null then update asa.matches set serve = p_serve where id = p_match; end if;
  if p_finish then
    if not (st ->> 'complete')::boolean then raise exception 'The match is not over yet.'; end if;
    return asa._set_result(p_match, p_games, 'played', (st ->> 'winner')::int, '', false, 'finish');
  end if;
  update asa.matches set games = p_games, status = 'in_progress', started_at = coalesce(started_at, now()), version = version + 1, updated_at = now()
  where id = p_match returning version into v;
  perform asa._log(c.tournament_id, p_match, 'score', jsonb_build_object('games', mm.games), jsonb_build_object('games', p_games), '');
  return v;
end $$;

-- the umpire's matches, now with when play started and the serve record
drop function if exists asa.my_matches();
create or replace function asa.my_matches()
returns table (match_id uuid, tournament text, category text, kind text, group_no int, round int, match_no int, court text, scheduled_at timestamptz,
               status text, games jsonb, version int, side1 text, side2 text, rules jsonb, started_at timestamptz, serve jsonb, discipline text)
language sql stable security definer set search_path = '' as $$
  select m.id, t.name, c.name, m.kind, m.group_no, m.round, m.position, m.court, m.scheduled_at, m.status, m.games, m.version,
         e1.label, e2.label, coalesce(c.rules, t.rules), m.started_at, m.serve, c.discipline
  from asa.matches m join asa.categories c on c.id = m.category_id join asa.tournaments t on t.id = c.tournament_id
  left join asa.entries e1 on e1.id = m.entry1_id left join asa.entries e2 on e2.id = m.entry2_id
  where m.umpire_id = (select auth.uid()) and public.is_staff() and m.status in ('ready', 'in_progress') and m.archived_at is null
    and (m.kind = 'extra' or c.draw_status = 'published')
  order by m.scheduled_at nulls last, m.round, m.position;
$$;

-- change details. Only keys present in p change. Scoring rules: administrator only, and only before any match is finished.
create or replace function asa.update_tournament(p_id uuid, p jsonb, p_version int) returns int
language plpgsql security definer set search_path = '' as $$
declare t asa.tournaments; v int;
begin
  select * into t from asa.tournaments where id = p_id for update;
  if not found then raise exception 'That tournament was not found.'; end if;
  perform asa._need_manager(p_id);
  perform asa._check_version(t.version, p_version);
  if p ? 'rules' then
    if not public.is_staff(array['admin', 'coach']) then
      raise exception 'Only the administrator can change scoring rules.' using errcode = 'PT403';
    end if;
    if exists (select 1 from asa.matches m join asa.categories c on c.id = m.category_id
               where c.tournament_id = p_id and m.status in ('in_progress', 'finished')) then
      raise exception 'Scoring rules cannot change after matches have been played.';
    end if;
  end if;
  update asa.tournaments set
    name          = case when p ? 'name' then p ->> 'name' else name end,
    description   = case when p ? 'description' then coalesce(p ->> 'description', '') else description end,
    venue         = case when p ? 'venue' then coalesce(p ->> 'venue', '') else venue end,
    starts_on     = case when p ? 'starts_on' then (p ->> 'starts_on')::date else starts_on end,
    ends_on       = case when p ? 'ends_on' then (p ->> 'ends_on')::date else ends_on end,
    start_time    = case when p ? 'start_time' then (p ->> 'start_time')::time else start_time end,
    reg_opens_at  = case when p ? 'reg_opens_at' then (p ->> 'reg_opens_at')::timestamptz else reg_opens_at end,
    reg_closes_at = case when p ? 'reg_closes_at' then (p ->> 'reg_closes_at')::timestamptz else reg_closes_at end,
    petition_closes_at = case when p ? 'petition_closes_at' then (p ->> 'petition_closes_at')::timestamptz else petition_closes_at end,
    fee_note      = case when p ? 'fee_note' then coalesce(p ->> 'fee_note', '') else fee_note end,
    payment_info  = case when p ? 'payment_info' then coalesce(p ->> 'payment_info', '') else payment_info end,
    payment_qr_path = case when p ? 'payment_qr_path' then nullif(p ->> 'payment_qr_path', '') else payment_qr_path end,
    poster_path   = case when p ? 'poster_path' then nullif(p ->> 'poster_path', '') else poster_path end,
    court_count   = case when p ? 'court_count' then (p ->> 'court_count')::int else court_count end,
    rules         = case when p ? 'rules' then p -> 'rules' else rules end,
    match_minutes = case when p ? 'match_minutes' then (p ->> 'match_minutes')::int else match_minutes end,
    is_public     = case when p ? 'is_public' then (p ->> 'is_public')::boolean else is_public end,
    require_id_photo = case when p ? 'require_id_photo' then (p ->> 'require_id_photo')::boolean else require_id_photo end,
    photo_keep_days  = case when p ? 'photo_keep_days' then (p ->> 'photo_keep_days')::int else photo_keep_days end,
    updated_at = now(), version = version + 1
  where id = p_id returning version into v;
  perform asa._log(p_id, null, 'tournament_updated', null, p, '');
  return v;
end $$;

revoke all on function asa.save_score(uuid, jsonb, int, boolean, jsonb), asa.my_matches() from public, anon, authenticated;
grant execute on function asa.save_score(uuid, jsonb, int, boolean, jsonb), asa.my_matches() to authenticated, service_role;
