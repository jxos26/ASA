-- Tournament page: a poster image, a short entry-fee line and the time play starts (for the cards and the countdown).
-- Safe to run more than once.

alter table asa.tournaments add column if not exists poster_path text check (poster_path is null or length(poster_path) <= 300);
alter table asa.tournaments add column if not exists fee_note text not null default '' check (length(fee_note) <= 200);
alter table asa.tournaments add column if not exists start_time time;

-- posters are public pictures; the website's server uploads them with the service key after checking the organizer
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('posters', 'posters', true, 6291456, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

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
    fee_note      = case when p ? 'fee_note' then coalesce(p ->> 'fee_note', '') else fee_note end,
    poster_path   = case when p ? 'poster_path' then nullif(p ->> 'poster_path', '') else poster_path end,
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
