-- Petitions and transparency: everyone registered in a category is listed publicly (names and clubs only), and players may
-- petition an entry they believe is above the category's level, until the petition deadline. Also a payment QR picture.
-- Safe to run more than once.

alter table asa.tournaments add column if not exists payment_qr_path text check (payment_qr_path is null or length(payment_qr_path) <= 300);
alter table asa.tournaments add column if not exists petition_closes_at timestamptz;

create table if not exists asa.petitions (
  id                 uuid primary key default gen_random_uuid(),
  tournament_id      uuid not null references asa.tournaments (id) on delete cascade,
  entry_id           uuid not null references asa.entries (id) on delete cascade,
  petitioner_name    text not null check (length(btrim(petitioner_name)) between 2 and 80),
  petitioner_contact text not null check (length(btrim(petitioner_contact)) between 3 and 200),
  reason             text not null check (length(btrim(reason)) between 10 and 2000),
  status             text not null default 'open' check (status in ('open', 'upheld', 'dismissed')),
  decision_note      text not null default '' check (length(decision_note) <= 1000),
  decided_by         uuid references auth.users (id) on delete set null,
  decided_at         timestamptz,
  created_at         timestamptz not null default now()
);
create index if not exists petitions_tournament on asa.petitions (tournament_id, created_at);
alter table asa.petitions enable row level security;          -- no policies: read and changed only through the functions below
grant all on asa.petitions to service_role;

-- everyone registered in a public tournament (pending, approved, waiting list): names and clubs only, for transparency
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
  where t.id = p_tournament and t.is_public and t.status <> 'draft' and e.status in ('pending', 'approved', 'waitlisted')
  order by c.sort, c.name, e.created_at;
$$;

-- a player files a petition (the website's server calls this after its anti-bot check)
create or replace function asa.file_petition(p_entry uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare t asa.tournaments; e asa.entries; id uuid;
begin
  select * into e from asa.entries where entries.id = p_entry;
  if not found or e.status not in ('pending', 'approved', 'waitlisted') then raise exception 'That registration was not found.'; end if;
  select tt.* into t from asa.tournaments tt join asa.categories c on c.tournament_id = tt.id where c.id = e.category_id;
  if not t.is_public or t.status in ('draft', 'completed', 'cancelled') then raise exception 'Petitions are not open for this tournament.'; end if;
  if t.petition_closes_at is not null and now() >= t.petition_closes_at then raise exception 'The petition deadline has passed.'; end if;
  if length(btrim(coalesce(p ->> 'reason', ''))) < 10 then raise exception 'Explain the reason for the petition (at least a sentence).'; end if;
  insert into asa.petitions (tournament_id, entry_id, petitioner_name, petitioner_contact, reason)
  values (t.id, p_entry, btrim(coalesce(p ->> 'name', '')), btrim(coalesce(p ->> 'contact', '')), btrim(p ->> 'reason'))
  returning petitions.id into id;
  perform asa._log(t.id, null, 'petition_filed', null, jsonb_build_object('petition', id, 'entry', p_entry), '');
  return id;
end $$;

-- organizers see the petitions of their tournament
create or replace function asa.list_petitions(p_tournament uuid)
returns table (id uuid, entry_id uuid, entry_label text, category_name text, petitioner_name text, petitioner_contact text, reason text,
               status text, decision_note text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform asa._need_manager(p_tournament);
  return query
    select pt.id, pt.entry_id, e.label, c.name, pt.petitioner_name, pt.petitioner_contact, pt.reason, pt.status, pt.decision_note, pt.created_at
    from asa.petitions pt join asa.entries e on e.id = pt.entry_id join asa.categories c on c.id = e.category_id
    where pt.tournament_id = p_tournament
    order by pt.status <> 'open', pt.created_at;
end $$;

-- the decision after due process: upheld (the player is above the level) or dismissed, with a note
create or replace function asa.decide_petition(p_petition uuid, p_status text, p_note text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare pt asa.petitions;
begin
  select * into pt from asa.petitions where id = p_petition;
  if not found then raise exception 'That petition was not found.'; end if;
  perform asa._need_manager(pt.tournament_id);
  if p_status not in ('open', 'upheld', 'dismissed') then raise exception 'Choose upheld, dismissed or open.'; end if;
  update asa.petitions set status = p_status, decision_note = btrim(coalesce(p_note, '')),
    decided_by = case when p_status = 'open' then null else (select auth.uid()) end,
    decided_at = case when p_status = 'open' then null else now() end
  where id = p_petition;
  perform asa._log(pt.tournament_id, null, 'petition_decided', null, jsonb_build_object('petition', p_petition, 'status', p_status), coalesce(p_note, ''));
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

revoke all on function asa.public_entries(uuid), asa.file_petition(uuid, jsonb), asa.list_petitions(uuid),
  asa.decide_petition(uuid, text, text) from public, anon, authenticated;
grant execute on function asa.public_entries(uuid) to anon, authenticated, service_role;
grant execute on function asa.list_petitions(uuid), asa.decide_petition(uuid, text, text) to authenticated, service_role;
grant execute on function asa.file_petition(uuid, jsonb) to service_role;
