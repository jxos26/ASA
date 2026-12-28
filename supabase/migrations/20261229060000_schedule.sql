-- Match schedule for the whole tournament: the playing days and hours, whether the public sees the schedule, and one
-- function that saves the auto-schedule (court and start time of many matches) in one go. Safe to run more than once.

-- [{"date": "2027-02-06", "start": "08:00", "end": "20:00"}, ...] (Manila time)
alter table asa.tournaments add column if not exists schedule_days jsonb not null default '[]' check (jsonb_typeof(schedule_days) = 'array');
alter table asa.tournaments add column if not exists schedule_public boolean not null default false;

-- organizers: set court and start time of many matches at once (the auto-schedule). Finished and started matches are left alone.
-- p_rows: [{"match": uuid, "court": "3", "at": "2027-02-06T00:00:00Z"}] (court/at null = clear)
create or replace function asa.apply_schedule(p_tournament uuid, p_rows jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare r jsonb; n int := 0;
begin
  perform asa._need_manager(p_tournament);
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then raise exception 'The schedule is not valid.'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    update asa.matches m set court = nullif(btrim(r ->> 'court'), ''), scheduled_at = nullif(r ->> 'at', '')::timestamptz,
                             version = m.version + 1, updated_at = now()
    from asa.categories c
    where m.id = (r ->> 'match')::uuid and c.id = m.category_id and c.tournament_id = p_tournament
      and m.status in ('pending', 'ready') and m.archived_at is null;
    if found then n := n + 1; end if;
  end loop;
  perform asa._log(p_tournament, null, 'schedule', null, jsonb_build_object('matches', n), '');
  return n;
end $$;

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
  if p ? 'schedule_days' and jsonb_typeof(p -> 'schedule_days') <> 'array' then raise exception 'The playing days are not valid.'; end if;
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
    schedule_days = case when p ? 'schedule_days' then p -> 'schedule_days' else schedule_days end,
    schedule_public = case when p ? 'schedule_public' then (p ->> 'schedule_public')::boolean else schedule_public end,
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

revoke all on function asa.apply_schedule(uuid, jsonb) from public, anon, authenticated;
grant execute on function asa.apply_schedule(uuid, jsonb) to authenticated, service_role;
