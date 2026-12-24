-- Arimao Sports Academy: the whole database, in one file.
-- Run it once in the Supabase SQL Editor on a new project (safe to run again; it only adds what is missing).
-- Then: Project Settings -> Data API -> Exposed schemas -> add "asa". Make yourself administrator (see the end of this file).
--
-- What is here
--   1. staff accounts: only staff sign in (administrator, coaches, organizers, umpires). Players never need an account.
--      A new account asks for a role and waits until the administrator or a coach approves it.
--   2. the tournament system (schema asa): tournaments -> categories -> entries -> matches, an append-only history,
--      standard badminton scoring checked by the server, draws, progression, corrections, check-in, standings, podiums.
--   3. Open Play: casual court rotation for club nights.
--   Every change goes through a function that checks who is asking; tables are read through row-level security.

-- ================================================================ 1. staff accounts
create table if not exists public.staff (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  email       text not null default '',
  role        text not null default 'umpire' check (role in ('admin', 'coach', 'organizer', 'umpire')),
  status      text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  asked_role  text not null default 'umpire',
  created_at  timestamptz not null default now(),
  decided_by  uuid references auth.users (id) on delete set null,
  decided_at  timestamptz
);
alter table public.staff enable row level security;            -- no policies: read and changed only through the functions below

-- every new account becomes a pending request, with the role it asked for at sign-up
create or replace function public.staff_on_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r text := coalesce(new.raw_user_meta_data ->> 'role', 'umpire');
begin
  if r not in ('coach', 'organizer', 'umpire') then r := 'umpire'; end if;
  insert into public.staff (user_id, email, role, asked_role) values (new.id, coalesce(new.email, ''), r, r) on conflict (user_id) do nothing;
  return new;
end $$;
drop trigger if exists staff_on_signup on auth.users;
create trigger staff_on_signup after insert on auth.users for each row execute function public.staff_on_signup();

-- is the signed-in person approved staff with one of these roles?
create or replace function public.is_staff(p_roles text[] default array['admin', 'coach', 'organizer', 'umpire'])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s where s.user_id = (select auth.uid()) and s.status = 'approved' and s.role = any (p_roles));
$$;
revoke all on function public.is_staff(text[]) from public, anon;
grant execute on function public.is_staff(text[]) to authenticated;

-- what the app shows about my own account
create or replace function public.my_staff() returns table (role text, status text, asked_role text)
language sql stable security definer set search_path = '' as $$
  select s.role, s.status, s.asked_role from public.staff s where s.user_id = (select auth.uid());
$$;
revoke all on function public.my_staff() from public, anon;
grant execute on function public.my_staff() to authenticated;

-- the Staff page: everyone who asked, for the administrator and coaches
create or replace function public.list_staff() returns table (user_id uuid, email text, role text, status text, asked_role text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff(array['admin', 'coach']) then raise exception 'Only the administrator or a coach can see staff requests.'; end if;
  return query select s.user_id, s.email, s.role, s.status, s.asked_role, s.created_at from public.staff s
                order by (s.status = 'pending') desc, s.created_at desc;
end $$;
revoke all on function public.list_staff() from public, anon;
grant execute on function public.list_staff() to authenticated;

-- approve, reject or change someone's role
create or replace function public.decide_staff(p_user uuid, p_status text, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); boss boolean := public.is_staff(array['admin']); t public.staff;
begin
  if not public.is_staff(array['admin', 'coach']) then raise exception 'Only the administrator or a coach can approve staff.'; end if;
  if p_user = me then raise exception 'You cannot change your own account.'; end if;
  if p_status not in ('approved', 'rejected', 'pending') or p_role not in ('admin', 'coach', 'organizer', 'umpire') then raise exception 'Choose a valid role and status.'; end if;
  select * into t from public.staff where user_id = p_user;
  if not found then raise exception 'That account was not found.'; end if;
  if not boss and (t.role in ('admin', 'coach') and t.status = 'approved' or p_role in ('admin', 'coach')) then
    raise exception 'Only the administrator can add or change coaches.';
  end if;
  update public.staff set status = p_status, role = p_role, decided_by = me, decided_at = now() where user_id = p_user;
end $$;
revoke all on function public.decide_staff(uuid, text, text) from public, anon;
grant execute on function public.decide_staff(uuid, text, text) to authenticated;

-- ================================================================ 2. the tournament system
create schema if not exists asa;
grant usage on schema asa to anon, authenticated, service_role;

-- ================================================================ scoring rules (pure functions)
-- rules = {"bestOf": 3, "points": 21, "cap": 30}. cap = points means "first to points" with no extension.
create or replace function asa.rules_ok(r jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(r) is distinct from 'object' or jsonb_typeof(r -> 'bestOf') is distinct from 'number'
     or jsonb_typeof(r -> 'points') is distinct from 'number' or jsonb_typeof(r -> 'cap') is distinct from 'number' then
    return false;
  end if;
  return (r ->> 'bestOf')::numeric in (1, 3, 5)
     and (r ->> 'points')::numeric % 1 = 0 and (r ->> 'points')::numeric between 5 and 50
     and (r ->> 'cap')::numeric % 1 = 0 and (r ->> 'cap')::numeric between (r ->> 'points')::numeric and 60;
end $$;

-- one game: -1 = impossible score, 0 = still being played, 1 or 2 = won by that side
create or replace function asa.game_state(a int, b int, r jsonb) returns int
language plpgsql immutable set search_path = '' as $$
declare p int := (r ->> 'points')::int; c int := (r ->> 'cap')::int;
        hi int := greatest(a, b); lo int := least(a, b); w int := case when a > b then 1 else 2 end;
begin
  if a is null or b is null or lo < 0 or hi > c then return -1; end if;
  if hi < p then return 0; end if;
  if c = p then return case when lo < hi then w else -1 end; end if;                 -- first to p, no extension
  if hi = p then return case when lo <= p - 2 then w else 0 end; end if;             -- 21-19 wins, 21-20 plays on
  if hi = c then return case when lo >= c - 2 and lo < c then w else -1 end; end if; -- 30-29 and 30-28 win
  return case when hi - lo = 2 then w when hi - lo < 2 then 0 else -1 end;           -- 22-20 wins, 23-20 cannot happen
end $$;

-- a whole match: games = [[21,15],[18,21],[21,19]] (side 1 first). The last game may still be in play.
-- Returns {"ok":true,"wins":[2,1],"winner":1,"complete":true} or {"ok":false,"error":"..."}
create or replace function asa.match_state(games jsonb, r jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare best int := (r ->> 'bestOf')::int; need int := (r ->> 'bestOf')::int / 2 + 1;
        w1 int := 0; w2 int := 0; n int; i int; g jsonb; s int; a int; b int;
begin
  if jsonb_typeof(games) is distinct from 'array' then
    return jsonb_build_object('ok', false, 'error', 'Scores must be a list of games.');
  end if;
  n := jsonb_array_length(games);
  if n > best then return jsonb_build_object('ok', false, 'error', format('A match has at most %s games.', best)); end if;
  for i in 0 .. n - 1 loop
    g := games -> i;
    if jsonb_typeof(g) is distinct from 'array' or jsonb_array_length(g) <> 2
       or jsonb_typeof(g -> 0) is distinct from 'number' or jsonb_typeof(g -> 1) is distinct from 'number' then
      return jsonb_build_object('ok', false, 'error', format('Game %s needs two scores.', i + 1));
    end if;
    if (g ->> 0)::numeric % 1 <> 0 or (g ->> 1)::numeric % 1 <> 0
       or (g ->> 0)::numeric not between 0 and 99 or (g ->> 1)::numeric not between 0 and 99 then
      return jsonb_build_object('ok', false, 'error', format('Game %s: scores must be whole numbers.', i + 1));
    end if;
    a := (g ->> 0)::int; b := (g ->> 1)::int;
    if w1 >= need or w2 >= need then
      return jsonb_build_object('ok', false, 'error', format('Game %s was entered after the match was already won.', i + 1));
    end if;
    s := asa.game_state(a, b, r);
    if s = -1 then return jsonb_build_object('ok', false, 'error', format('Game %s: %s-%s is not a possible score.', i + 1, a, b)); end if;
    if s = 0 and i < n - 1 then
      return jsonb_build_object('ok', false, 'error', format('Game %s (%s-%s) is not finished, so the next game cannot start.', i + 1, a, b));
    end if;
    if s = 1 then w1 := w1 + 1; elsif s = 2 then w2 := w2 + 1; end if;
  end loop;
  return jsonb_build_object('ok', true, 'wins', jsonb_build_array(w1, w2),
    'winner', case when w1 >= need then 1 when w2 >= need then 2 end, 'complete', w1 >= need or w2 >= need);
end $$;

-- ================================================================ tables
create table if not exists asa.tournaments (
  id             uuid primary key default gen_random_uuid(),
  slug           text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{2,59}$'),
  name           text not null check (length(btrim(name)) between 2 and 120),
  description    text not null default '' check (length(description) <= 5000),
  venue          text not null default '' check (length(venue) <= 200),
  starts_on      date,
  ends_on        date,
  reg_opens_at   timestamptz,
  reg_closes_at  timestamptz,
  status         text not null default 'draft' check (status in ('draft', 'upcoming', 'registration_open', 'registration_closed', 'ongoing', 'completed', 'cancelled')),
  rules          jsonb not null default '{"bestOf": 3, "points": 21, "cap": 30}' check (asa.rules_ok(rules)),
  match_minutes  int not null default 30 check (match_minutes between 10 and 180),
  is_public      boolean not null default false,
  created_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  version        int not null default 0,
  check (ends_on is null or starts_on is null or ends_on >= starts_on),
  check (reg_closes_at is null or reg_opens_at is null or reg_closes_at > reg_opens_at)
);

-- who helps run a tournament besides its creator: extra organizers, umpires, read-only viewers
create table if not exists asa.tournament_staff (
  tournament_id  uuid not null references asa.tournaments (id) on delete cascade,
  user_id        uuid not null references auth.users (id) on delete cascade,
  role           text not null check (role in ('organizer', 'umpire', 'viewer')),
  primary key (tournament_id, user_id)
);

create table if not exists asa.categories (
  id             uuid primary key default gen_random_uuid(),
  tournament_id  uuid not null references asa.tournaments (id) on delete cascade,
  name           text not null check (length(btrim(name)) between 2 and 80),
  discipline     text not null check (discipline in ('singles', 'doubles')),
  gender         text not null default 'open' check (gender in ('men', 'women', 'mixed', 'open')),
  level          text not null default 'open' check (level in ('novice', 'intermediate', 'advanced', 'open')),
  min_age        int check (min_age between 0 and 120),
  max_age        int check (max_age between 0 and 120),
  capacity       int not null default 16 check (capacity between 2 and 256),
  format         text not null default 'single_elimination',                   -- checked below (categories_format_check)
  rules          jsonb check (rules is null or asa.rules_ok(rules)),          -- null = the tournament's rules
  requirements   text not null default '' check (length(requirements) <= 2000),
  draw_status    text not null default 'none' check (draw_status in ('none', 'draft', 'published')),
  sort           int not null default 0,
  created_at     timestamptz not null default now(),
  version        int not null default 0,
  unique (tournament_id, name),
  check (max_age is null or min_age is null or max_age >= min_age),
  check (gender <> 'mixed' or discipline = 'doubles')
);

-- personal details: only organizers of the tournament read these (through asa.list_entries)
create table if not exists asa.players (
  id          uuid primary key default gen_random_uuid(),
  full_name   text not null check (length(btrim(full_name)) between 2 and 80),
  birth_date  date,
  gender      text check (gender in ('male', 'female')),
  email       text not null default '' check (length(email) <= 200),
  phone       text not null default '' check (length(phone) <= 40),
  club        text not null default '' check (length(club) <= 120),
  created_at  timestamptz not null default now()
);

-- one registration: a player (singles) or a pair (doubles) in one category
create table if not exists asa.entries (
  id              uuid primary key default gen_random_uuid(),
  category_id     uuid not null references asa.categories (id),
  player1_id      uuid not null references asa.players (id),
  player2_id      uuid references asa.players (id),
  label           text not null,                                           -- the public name: "Ana Cruz / Ben Lim"
  status          text not null default 'pending' check (status in ('pending', 'approved', 'waitlisted', 'rejected', 'withdrawn')),
  reason          text not null default '',
  seed            int check (seed between 1 and 256),
  payment_status  text not null default 'unpaid' check (payment_status in ('unpaid', 'paid', 'waived')),
  created_at      timestamptz not null default now(),
  decided_by      uuid references auth.users (id) on delete set null,
  decided_at      timestamptz,
  version         int not null default 0,
  check (player2_id is null or player2_id <> player1_id)
);
create index if not exists entries_category on asa.entries (category_id, status, created_at);

create table if not exists asa.matches (
  id             uuid primary key default gen_random_uuid(),
  category_id    uuid not null references asa.categories (id),
  kind           text not null check (kind in ('knockout', 'group', 'extra')),   -- extra = friendly match outside the draw
  round          int not null default 1,
  position       int not null default 1,
  entry1_id      uuid references asa.entries (id),
  entry2_id      uuid references asa.entries (id),
  next_match_id  uuid references asa.matches (id),                              -- knockout: where the winner goes
  next_slot      smallint check (next_slot in (1, 2)),
  status         text not null default 'pending' check (status in ('pending', 'ready', 'in_progress', 'finished', 'cancelled')),
  outcome        text check (outcome in ('played', 'walkover', 'retired', 'disqualified')),
  winner_slot    smallint check (winner_slot in (1, 2)),
  games          jsonb not null default '[]' check (jsonb_typeof(games) = 'array' and jsonb_array_length(games) <= 5),
  court          text check (length(court) <= 40),
  scheduled_at   timestamptz,
  umpire_id      uuid references auth.users (id) on delete set null,
  started_at     timestamptz,
  finished_at    timestamptz,
  archived_at    timestamptz,                                                   -- only extra matches are ever archived
  updated_at     timestamptz not null default now(),
  version        int not null default 0,
  check (entry1_id is null or entry2_id is null or entry1_id <> entry2_id),
  check ((status = 'finished') = (winner_slot is not null and outcome is not null)),
  check (kind <> 'extra' or next_match_id is null),
  check (archived_at is null or kind = 'extra'),
  check ((next_match_id is null) = (next_slot is null))
);
-- columns added after the first version. "if not exists" also brings a database made with the older steps up to date.
alter table asa.tournaments add column if not exists require_id_photo boolean not null default false;      -- registration asks for an ID photo per player
alter table asa.tournaments add column if not exists photo_keep_days int not null default 30 check (photo_keep_days between 1 and 30); -- days after the event
alter table asa.categories add column if not exists group_count int not null default 2 check (group_count between 1 and 32);   -- groups_knockout: how many groups
alter table asa.categories add column if not exists advance int not null default 2 check (advance between 1 and 8);            -- groups_knockout: how many go through per group
alter table asa.categories drop constraint if exists categories_format_check;
alter table asa.categories add constraint categories_format_check check (format in ('single_elimination', 'round_robin', 'groups_knockout'));
alter table asa.players add column if not exists id_photo_path text;          -- private storage bucket id-photos; deleted after photo_delete_after
alter table asa.players add column if not exists id_check jsonb;              -- what the automatic age check read from the ID photo
alter table asa.players add column if not exists photo_delete_after date;
alter table asa.entries add column if not exists checked_in_at timestamptz;   -- arrived at the venue
alter table asa.matches add column if not exists group_no int;                -- group matches of groups_knockout: which group
drop index if exists asa.matches_place;
create unique index if not exists matches_slot on asa.matches (category_id, kind, coalesce(group_no, 0), round, position) where kind <> 'extra';
create index if not exists matches_umpire on asa.matches (umpire_id) where umpire_id is not null;
create index if not exists matches_next on asa.matches (next_match_id) where next_match_id is not null;

-- the history: every score, correction, reset, status change and decision. Append-only.
create table if not exists asa.events (
  id             bigint generated always as identity primary key,
  tournament_id  uuid not null references asa.tournaments (id),
  match_id       uuid references asa.matches (id),
  actor          uuid,
  action         text not null,
  before         jsonb,
  after          jsonb,
  reason         text not null default '',
  at             timestamptz not null default now()
);
create index if not exists events_match on asa.events (match_id, id) where match_id is not null;
create index if not exists events_tournament on asa.events (tournament_id, id);

create or replace function asa._history_is_locked() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'The history cannot be changed or deleted.';
end $$;
drop trigger if exists events_locked on asa.events;
create trigger events_locked before update or delete on asa.events for each row execute function asa._history_is_locked();
drop trigger if exists events_no_truncate on asa.events;
create trigger events_no_truncate before truncate on asa.events for each statement execute function asa._history_is_locked();

-- ================================================================ who may do what
-- admin and coach (step 34) run everything; an organizer runs the tournaments they created or were added to.
create or replace function asa.can_manage(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_staff(array['admin', 'coach'])
      or (public.is_staff(array['organizer']) and exists (select 1 from asa.tournaments x where x.id = t and x.created_by = (select auth.uid())))
      or (public.is_staff() and exists (select 1 from asa.tournament_staff s where s.tournament_id = t and s.user_id = (select auth.uid()) and s.role = 'organizer'));
$$;

-- staff of this tournament (any role) can see it even before it is public
create or replace function asa.can_see(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select asa.can_manage(t)
      or (public.is_staff() and exists (select 1 from asa.tournament_staff s where s.tournament_id = t and s.user_id = (select auth.uid())));
$$;

create or replace function asa._log(t uuid, m uuid, act text, b jsonb, a jsonb, why text default '') returns void
language sql security definer set search_path = '' as $$
  insert into asa.events (tournament_id, match_id, actor, action, before, after, reason)
  values (t, m, (select auth.uid()), act, b, a, coalesce(why, ''));
$$;

create or replace function asa._need_manager(t uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not asa.can_manage(t) then
    raise exception 'Only an organizer of this tournament can do that.' using errcode = 'PT403';
  end if;
end $$;

create or replace function asa._check_version(have int, sent int) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if sent is null or sent <> have then
    raise exception 'Someone else changed this in the meantime. Reload to see the latest, then try again.' using errcode = 'PT409', hint = 'stale';
  end if;
end $$;

-- ================================================================ read access (row-level security)
alter table asa.tournaments enable row level security;
alter table asa.tournament_staff enable row level security;
alter table asa.categories enable row level security;
alter table asa.players enable row level security;
alter table asa.entries enable row level security;
alter table asa.matches enable row level security;
alter table asa.events enable row level security;

drop policy if exists read_tournaments on asa.tournaments;
create policy read_tournaments on asa.tournaments for select to anon, authenticated
  using ((is_public and status <> 'draft') or asa.can_see(id));
drop policy if exists read_staff on asa.tournament_staff;
create policy read_staff on asa.tournament_staff for select to authenticated
  using (user_id = (select auth.uid()) or asa.can_manage(tournament_id));
drop policy if exists read_categories on asa.categories;
create policy read_categories on asa.categories for select to anon, authenticated
  using (exists (select 1 from asa.tournaments t where t.id = tournament_id));            -- the tournament's own rule applies
drop policy if exists read_entries on asa.entries;
create policy read_entries on asa.entries for select to anon, authenticated
  using (exists (select 1 from asa.categories c where c.id = category_id and (status = 'approved' or asa.can_see(c.tournament_id)
           or (c.draw_status = 'published' and exists (select 1 from asa.matches m where m.category_id = c.id and entries.id in (m.entry1_id, m.entry2_id)))))); -- withdrawn later: name stays in the draw
drop policy if exists read_matches on asa.matches;
create policy read_matches on asa.matches for select to anon, authenticated
  using (exists (select 1 from asa.categories c where c.id = category_id
                 and ((c.draw_status = 'published' and archived_at is null) or asa.can_see(c.tournament_id))));
drop policy if exists read_events on asa.events;
create policy read_events on asa.events for select to authenticated using (asa.can_manage(tournament_id));
-- asa.players has no policy: nobody reads it directly.

revoke all on all tables in schema asa from anon, authenticated;
grant select on asa.tournaments, asa.categories, asa.matches to anon, authenticated;
grant select (id, category_id, label, status, seed, created_at, checked_in_at) on asa.entries to anon, authenticated;   -- no payment status or reasons
grant select on asa.events, asa.tournament_staff to authenticated;
grant all on all tables in schema asa to service_role;

-- live updates for scoreboards (the database stays the source of truth)
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'asa' and tablename = 'matches') then
    alter publication supabase_realtime add table asa.matches;
  end if;
end $$;

-- ================================================================ tournaments
create or replace function asa.create_tournament(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare id uuid; s text;
begin
  if not public.is_staff(array['admin', 'coach', 'organizer']) then
    raise exception 'Only approved organizers can create tournaments.' using errcode = 'PT403';
  end if;
  if p ? 'rules' and not public.is_staff(array['admin', 'coach']) then
    raise exception 'Only the administrator can change scoring rules.' using errcode = 'PT403';
  end if;
  s := coalesce(nullif(p ->> 'slug', ''),
                trim(both '-' from left(regexp_replace(lower(coalesce(p ->> 'name', '')), '[^a-z0-9]+', '-', 'g'), 40)) || '-' || substr(md5(random()::text), 1, 5));
  insert into asa.tournaments (slug, name, description, venue, starts_on, ends_on, reg_opens_at, reg_closes_at, rules, match_minutes, created_by)
  values (s, coalesce(p ->> 'name', ''), coalesce(p ->> 'description', ''), coalesce(p ->> 'venue', ''),
          (p ->> 'starts_on')::date, (p ->> 'ends_on')::date, (p ->> 'reg_opens_at')::timestamptz, (p ->> 'reg_closes_at')::timestamptz,
          coalesce(p -> 'rules', '{"bestOf": 3, "points": 21, "cap": 30}'), coalesce((p ->> 'match_minutes')::int, 30), (select auth.uid()))
  returning tournaments.id into id;
  perform asa._log(id, null, 'tournament_created', null, p, '');
  return id;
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
    reg_opens_at  = case when p ? 'reg_opens_at' then (p ->> 'reg_opens_at')::timestamptz else reg_opens_at end,
    reg_closes_at = case when p ? 'reg_closes_at' then (p ->> 'reg_closes_at')::timestamptz else reg_closes_at end,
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

create or replace function asa.set_tournament_status(p_id uuid, p_status text, p_version int, p_reason text default '') returns int
language plpgsql security definer set search_path = '' as $$
declare t asa.tournaments; v int; allowed text[];
begin
  select * into t from asa.tournaments where id = p_id for update;
  if not found then raise exception 'That tournament was not found.'; end if;
  perform asa._need_manager(p_id);
  perform asa._check_version(t.version, p_version);
  allowed := case t.status
    when 'draft'               then array['upcoming', 'registration_open', 'cancelled']
    when 'upcoming'            then array['draft', 'registration_open', 'ongoing', 'cancelled']
    when 'registration_open'   then array['registration_closed', 'cancelled']
    when 'registration_closed' then array['registration_open', 'ongoing', 'cancelled']
    when 'ongoing'             then array['completed', 'cancelled']
    when 'completed'           then array['ongoing']
    when 'cancelled'           then array['draft'] end;
  if not (p_status = any (allowed)) then
    raise exception 'A % tournament cannot become %. Allowed next: %.', replace(t.status, '_', ' '), replace(p_status, '_', ' '), replace(array_to_string(allowed, ', '), '_', ' ');
  end if;
  if p_status in ('upcoming', 'registration_open', 'ongoing') and t.starts_on is null then
    raise exception 'Set the tournament dates first.';
  end if;
  if p_status = 'registration_open' and t.reg_closes_at is not null and t.reg_closes_at <= now() then
    raise exception 'The registration closing date has passed. Change it first.';
  end if;
  if p_status = 'completed' and exists (
       select 1 from asa.matches m join asa.categories c on c.id = m.category_id
       where c.tournament_id = p_id and m.kind <> 'extra' and m.status not in ('finished', 'cancelled')) then
    raise exception 'Some matches are not finished yet.';
  end if;
  if p_status = 'cancelled' and btrim(coalesce(p_reason, '')) = '' then raise exception 'Give a reason for cancelling.'; end if;
  update asa.tournaments set status = p_status, updated_at = now(), version = version + 1 where id = p_id returning version into v;
  perform asa._log(p_id, null, 'status', jsonb_build_object('status', t.status), jsonb_build_object('status', p_status), p_reason);
  return v;
end $$;

-- add or remove a helper: role organizer / umpire / viewer, or null to remove
create or replace function asa.set_tournament_staff(p_id uuid, p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform asa._need_manager(p_id);
  if p_role is null then
    delete from asa.tournament_staff where tournament_id = p_id and user_id = p_user;
  else
    if not exists (select 1 from public.staff s where s.user_id = p_user and s.status = 'approved') then
      raise exception 'That person is not approved staff yet.';
    end if;
    insert into asa.tournament_staff (tournament_id, user_id, role) values (p_id, p_user, p_role)
    on conflict (tournament_id, user_id) do update set role = excluded.role;
  end if;
  perform asa._log(p_id, null, 'staff', null, jsonb_build_object('user', p_user, 'role', p_role), '');
end $$;

-- ================================================================ categories
-- p_id null = new category. Once a draw exists only the name and requirements can change.
create or replace function asa.save_category(p_tournament uuid, p_id uuid, p jsonb, p_version int default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare c asa.categories; id uuid; held int;
begin
  perform asa._need_manager(p_tournament);
  if p ? 'rules' and not public.is_staff(array['admin', 'coach']) then
    raise exception 'Only the administrator can change scoring rules.' using errcode = 'PT403';
  end if;
  if p_id is null then
    insert into asa.categories (tournament_id, name, discipline, gender, level, min_age, max_age, capacity, format, group_count, advance, rules, requirements, sort)
    values (p_tournament, coalesce(p ->> 'name', ''), coalesce(p ->> 'discipline', ''), coalesce(p ->> 'gender', 'open'), coalesce(p ->> 'level', 'open'),
            (p ->> 'min_age')::int, (p ->> 'max_age')::int, coalesce((p ->> 'capacity')::int, 16), coalesce(p ->> 'format', 'single_elimination'),
            coalesce((p ->> 'group_count')::int, 2), coalesce((p ->> 'advance')::int, 2),
            p -> 'rules', coalesce(p ->> 'requirements', ''), coalesce((p ->> 'sort')::int, 0))
    returning categories.id into id;
    perform asa._log(p_tournament, null, 'category_created', null, p, '');
    return id;
  end if;
  select * into c from asa.categories where categories.id = p_id and tournament_id = p_tournament for update;
  if not found then raise exception 'That category was not found.'; end if;
  perform asa._check_version(c.version, p_version);
  if c.draw_status <> 'none' and exists (select 1 from jsonb_object_keys(p) k where k not in ('name', 'requirements', 'sort')) then
    raise exception 'The draw is already made, so only the name and requirements can change.';
  end if;
  if p ? 'capacity' then
    select count(*) into held from asa.entries where category_id = p_id and status in ('pending', 'approved');
    if (p ->> 'capacity')::int < held then raise exception 'There are already % registrations holding a place.', held; end if;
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
    version = version + 1
  where categories.id = p_id;
  perform asa._log(p_tournament, null, 'category_updated', to_jsonb(c), p, '');
  return p_id;
end $$;

-- ================================================================ registration
-- why this player list cannot enter this category (null = eligible). Ages count on the first day of the tournament.
create or replace function asa._entry_problem(c asa.categories, t asa.tournaments, p1 asa.players, p2 asa.players) returns text
language plpgsql stable set search_path = '' as $$
declare ref date := coalesce(t.starts_on, current_date); pl asa.players; ages int; males int := 0; females int := 0;
begin
  if c.discipline = 'doubles' and p2.full_name is null then return 'This is a doubles category: add a partner.'; end if;
  if c.discipline = 'singles' and p2.full_name is not null then return 'This is a singles category: register one player.'; end if;
  foreach pl in array array[p1, p2] loop
    continue when pl.full_name is null;
    if (c.min_age is not null or c.max_age is not null) and pl.birth_date is null then
      return format('%s: enter a date of birth.', pl.full_name);
    end if;
    if pl.birth_date is not null then
      ages := extract(year from age(ref, pl.birth_date))::int;
      if c.min_age is not null and ages < c.min_age then return format('%s is %s; this category is for ages %s and up.', pl.full_name, ages, c.min_age); end if;
      if c.max_age is not null and ages > c.max_age then return format('%s is %s; this category is for ages %s and under.', pl.full_name, ages, c.max_age); end if;
    end if;
    if c.gender <> 'open' and pl.gender is null then return format('%s: choose male or female.', pl.full_name); end if;
    if pl.gender = 'male' then males := males + 1; elsif pl.gender = 'female' then females := females + 1; end if;
  end loop;
  if c.gender = 'men' and females > 0 then return 'This category is for men only.'; end if;
  if c.gender = 'women' and males > 0 then return 'This category is for women only.'; end if;
  if c.gender = 'mixed' and (males <> 1 or females <> 1) then return 'A mixed pair is one man and one woman.'; end if;
  if p2.full_name is not null and lower(btrim(p1.full_name)) = lower(btrim(p2.full_name)) and p1.birth_date is not distinct from p2.birth_date then
    return 'The two players are the same person.';
  end if;
  return null;
end $$;

create or replace function asa._player(p jsonb) returns asa.players
language plpgsql immutable set search_path = '' as $$
declare r asa.players;
begin
  if p is null or jsonb_typeof(p) = 'null' then return r; end if;
  r.full_name := btrim(coalesce(p ->> 'full_name', ''));
  if length(r.full_name) < 2 then raise exception 'Enter each player''s full name.'; end if;
  r.birth_date := nullif(p ->> 'birth_date', '')::date;
  r.gender := nullif(p ->> 'gender', '');
  r.email := coalesce(p ->> 'email', ''); r.phone := coalesce(p ->> 'phone', ''); r.club := coalesce(p ->> 'club', '');
  r.id_photo_path := nullif(p ->> 'id_photo_path', ''); r.id_check := p -> 'id_check'; r.photo_delete_after := nullif(p ->> 'photo_delete_after', '')::date;
  return r;
end $$;

-- shared by the public form and by organizers adding someone by hand.
-- A full category puts the entry on the waiting list. The category row is locked, so two people cannot take the last place at once.
create or replace function asa._register(p_category uuid, p_player1 jsonb, p_player2 jsonb, p_public boolean)
returns table (entry_id uuid, entry_status text)
language plpgsql security definer set search_path = '' as $$
declare c asa.categories; t asa.tournaments; r1 asa.players; r2 asa.players; why text; held int; st text; id1 uuid; id2 uuid; eid uuid;
begin
  select * into c from asa.categories where id = p_category for update;
  if not found then raise exception 'That category was not found.'; end if;
  select * into t from asa.tournaments where id = c.tournament_id;
  if p_public then
    if not t.is_public or t.status <> 'registration_open'
       or (t.reg_opens_at is not null and now() < t.reg_opens_at) or (t.reg_closes_at is not null and now() >= t.reg_closes_at) then
      raise exception 'Registration for this tournament is not open.';
    end if;
  elsif t.status in ('completed', 'cancelled') then
    raise exception 'This tournament is %.', t.status;
  end if;
  if c.draw_status <> 'none' then raise exception 'The draw for this category is already made.'; end if;
  r1 := asa._player(p_player1); r2 := asa._player(p_player2);
  why := asa._entry_problem(c, t, r1, r2);
  if why is not null then raise exception '%', why; end if;
  if exists (select 1 from asa.entries e join asa.players p on p.id in (e.player1_id, e.player2_id)
             where e.category_id = p_category and e.status in ('pending', 'approved', 'waitlisted')
               and ((lower(p.full_name) = lower(r1.full_name) and p.birth_date is not distinct from r1.birth_date)
                 or (r2.full_name is not null and lower(p.full_name) = lower(r2.full_name) and p.birth_date is not distinct from r2.birth_date))) then
    raise exception 'A player in this registration is already registered in this category.';
  end if;
  insert into asa.players (full_name, birth_date, gender, email, phone, club, id_photo_path, id_check, photo_delete_after)
  values (r1.full_name, r1.birth_date, r1.gender, r1.email, r1.phone, r1.club, r1.id_photo_path, r1.id_check, r1.photo_delete_after) returning id into id1;
  if r2.full_name is not null then
    insert into asa.players (full_name, birth_date, gender, email, phone, club, id_photo_path, id_check, photo_delete_after)
    values (r2.full_name, r2.birth_date, r2.gender, r2.email, r2.phone, r2.club, r2.id_photo_path, r2.id_check, r2.photo_delete_after) returning id into id2;
  end if;
  select count(*) into held from asa.entries where category_id = p_category and status in ('pending', 'approved');
  st := case when held >= c.capacity then 'waitlisted' else 'pending' end;
  insert into asa.entries (category_id, player1_id, player2_id, label, status)
  values (p_category, id1, id2, r1.full_name || coalesce(' / ' || r2.full_name, ''), st) returning id into eid;
  perform asa._log(t.id, null, 'registered', null, jsonb_build_object('entry', eid, 'category', p_category, 'status', st), '');
  return query select eid, st;
end $$;

-- the public registration form. Only the website's server calls this (with the service key), after its anti-bot check.
create or replace function asa.register_entry(p_category uuid, p_player1 jsonb, p_player2 jsonb default null)
returns table (entry_id uuid, entry_status text)
language sql security definer set search_path = '' as $$
  select * from asa._register(p_category, p_player1, p_player2, true);
$$;

-- an organizer adds a registration by hand (any time before the draw)
create or replace function asa.add_entry(p_category uuid, p_player1 jsonb, p_player2 jsonb default null)
returns table (entry_id uuid, entry_status text)
language plpgsql security definer set search_path = '' as $$
begin
  perform asa._need_manager((select tournament_id from asa.categories where id = p_category));
  return query select * from asa._register(p_category, p_player1, p_player2, false);
end $$;

-- approve / reject (with a reason) / withdraw / back to pending. A freed place goes to the first on the waiting list.
create or replace function asa.decide_entry(p_entry uuid, p_status text, p_version int, p_reason text default '') returns int
language plpgsql security definer set search_path = '' as $$
declare e asa.entries; c asa.categories; t asa.tournaments; held int; why text; v int; nxt uuid; r1 asa.players; r2 asa.players;
begin
  select * into e from asa.entries where id = p_entry;
  if not found then raise exception 'That registration was not found.'; end if;
  select * into c from asa.categories where id = e.category_id for update;
  select * into e from asa.entries where id = p_entry for update;
  select * into t from asa.tournaments where id = c.tournament_id;
  perform asa._need_manager(t.id);
  perform asa._check_version(e.version, p_version);
  if p_status is null or p_status not in ('approved', 'rejected', 'withdrawn', 'pending') then raise exception 'Choose approve, reject or withdraw.'; end if;
  if p_status = e.status then return e.version; end if;
  if c.draw_status <> 'none' and p_status <> 'withdrawn' then
    raise exception 'The draw is already made. Clear the draft draw first, or record a walkover instead.';
  end if;
  if c.draw_status = 'published' and exists (select 1 from asa.matches m where m.category_id = c.id and m.status in ('ready', 'in_progress')
                                             and p_entry in (m.entry1_id, m.entry2_id)) then
    raise exception 'Record a walkover for their next match first, so the draw stays correct.';
  end if;
  if p_status = 'rejected' and btrim(coalesce(p_reason, '')) = '' then raise exception 'Give a reason for rejecting.'; end if;
  if p_status in ('approved', 'pending') and e.status not in ('pending', 'approved') then
    select count(*) into held from asa.entries where category_id = c.id and status in ('pending', 'approved');
    if held >= c.capacity then raise exception 'The category is full (% places).', c.capacity; end if;
  end if;
  if p_status = 'approved' then
    select * into r1 from asa.players where id = e.player1_id;
    select * into r2 from asa.players where id = e.player2_id;
    why := asa._entry_problem(c, t, r1, r2);
    if why is not null then raise exception 'Not eligible: %', why; end if;
  end if;
  update asa.entries set status = p_status, reason = coalesce(p_reason, ''), decided_by = (select auth.uid()), decided_at = now(), version = version + 1
  where id = p_entry returning version into v;
  perform asa._log(t.id, null, 'entry_' || p_status, jsonb_build_object('entry', p_entry, 'status', e.status), jsonb_build_object('entry', p_entry, 'status', p_status), p_reason);
  if e.status in ('pending', 'approved') and p_status in ('rejected', 'withdrawn') and c.draw_status = 'none' then
    select id into nxt from asa.entries where category_id = c.id and status = 'waitlisted' order by created_at, id limit 1;
    if nxt is not null then
      update asa.entries set status = 'pending', version = version + 1 where id = nxt;
      perform asa._log(t.id, null, 'entry_from_waitlist', null, jsonb_build_object('entry', nxt), '');
    end if;
  end if;
  return v;
end $$;

drop function if exists asa.set_seed(uuid, int);
create or replace function asa.set_seed(p_entry uuid, p_seed int, p_version int) returns int
language plpgsql security definer set search_path = '' as $$
declare c asa.categories; e asa.entries; v int;
begin
  select c2.* into c from asa.categories c2 join asa.entries x on x.category_id = c2.id where x.id = p_entry for update of c2;
  if not found then raise exception 'That registration was not found.'; end if;
  perform asa._need_manager(c.tournament_id);
  select * into e from asa.entries where id = p_entry for update;
  perform asa._check_version(e.version, p_version);
  if c.draw_status <> 'none' then raise exception 'Seeds are set before the draw is made.'; end if;
  if p_seed is not null and exists (select 1 from asa.entries where category_id = c.id and seed = p_seed and id <> p_entry
                                    and status in ('pending', 'approved', 'waitlisted')) then
    raise exception 'Seed % is already given to another entry.', p_seed;
  end if;
  update asa.entries set seed = p_seed, version = version + 1 where id = p_entry returning version into v;
  return v;
end $$;

-- organizers only: registrations with contact details
create or replace function asa.list_entries(p_category uuid)
returns table (id uuid, label text, status text, reason text, seed int, payment_status text, created_at timestamptz, version int, players jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform asa._need_manager((select tournament_id from asa.categories where categories.id = p_category));
  return query
    select e.id, e.label, e.status, e.reason, e.seed, e.payment_status, e.created_at, e.version,
           jsonb_agg(to_jsonb(p) - 'created_at' order by p.id = e.player2_id)
    from asa.entries e join asa.players p on p.id in (e.player1_id, e.player2_id)
    where e.category_id = p_category
    group by e.id order by e.status = 'waitlisted', e.created_at;
end $$;

-- ================================================================ draws
-- the seed on each line of a knockout bracket of size sz: 1, 8, 4, 5, 2, 7, 3, 6 for 8. Seeds 1 and 2 can only meet in the final.
create or replace function asa._seed_lines(sz int) returns int[]
language plpgsql immutable set search_path = '' as $$
declare ord int[] := array[1]; nw int[]; s int;
begin
  while array_length(ord, 1) < sz loop
    nw := '{}';
    foreach s in array ord loop nw := nw || s || (2 * array_length(ord, 1) + 1 - s); end loop;
    ord := nw;
  end loop;
  return ord;
end $$;

-- everyone in ids plays everyone else once (circle method). p_group = the group number, or null for a single table.
create or replace function asa._round_robin(p_category uuid, ids uuid[], p_group int) returns void
language plpgsql security definer set search_path = '' as $$
declare lst uuid[] := ids; m int; r int; p int; pos int; a uuid; b uuid;
begin
  if coalesce(array_length(ids, 1), 0) % 2 = 1 then lst := lst || null::uuid; end if;      -- null = a bye
  m := coalesce(array_length(lst, 1), 0);
  for r in 1 .. m - 1 loop
    pos := 0;
    for p in 1 .. m / 2 loop
      a := lst[p]; b := lst[m + 1 - p];
      if a is not null and b is not null then
        pos := pos + 1;
        insert into asa.matches (category_id, kind, group_no, round, position, entry1_id, entry2_id, status)
        values (p_category, 'group', p_group, r, pos, a, b, 'ready');
      end if;
    end loop;
    lst := array[lst[1], lst[m]] || lst[2 : m - 1];                             -- rotate everyone except the first
  end loop;
end $$;

-- a single-elimination bracket. ids are in seed order (ids[1] = seed 1). The best seeds get the byes.
create or replace function asa._knockout(p_category uuid, ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare n int := coalesce(array_length(ids, 1), 0); sz int := 1; rounds int; ord int[]; r int; p int; a uuid; b uuid; nid uuid;
begin
  while sz < n loop sz := sz * 2; end loop;
  rounds := round(ln(sz) / ln(2))::int;
  ord := asa._seed_lines(sz);
  for r in reverse rounds .. 1 loop                                            -- final first, so each match knows where its winner goes
    for p in 1 .. sz >> r loop
      continue when r = 1 and (ord[2 * p - 1] > n or ord[2 * p] > n);          -- a bye: no first-round match
      select id into nid from asa.matches where category_id = p_category and kind = 'knockout' and round = r + 1 and position = (p + 1) / 2;
      insert into asa.matches (category_id, kind, round, position, next_match_id, next_slot)
      values (p_category, 'knockout', r, p, nid, case when nid is null then null when p % 2 = 1 then 1 else 2 end);
    end loop;
  end loop;
  for p in 1 .. sz / 2 loop
    a := case when ord[2 * p - 1] <= n then ids[ord[2 * p - 1]] end;
    b := case when ord[2 * p] <= n then ids[ord[2 * p]] end;
    if a is not null and b is not null then
      update asa.matches set entry1_id = a, entry2_id = b where category_id = p_category and kind = 'knockout' and round = 1 and position = p;
    else                                                                       -- the seeded player goes straight to round 2
      update asa.matches set entry1_id = case when p % 2 = 1 then coalesce(a, b) else entry1_id end,
                             entry2_id = case when p % 2 = 0 then coalesce(a, b) else entry2_id end
      where category_id = p_category and kind = 'knockout' and round = 2 and position = (p + 1) / 2;
    end if;
  end loop;
  update asa.matches set status = 'ready' where category_id = p_category and kind = 'knockout' and entry1_id is not null and entry2_id is not null;
end $$;

-- makes a draft draw from the approved entries. Seeds first (1 = best), the rest in random order.
-- Knockout: standard seeding, the best seeds get the byes. Round robin: everyone plays everyone once.
-- Groups then knockout: entries go into balanced groups (snake order by seed); asa.advance_to_knockout makes the knockout later.
create or replace function asa.generate_draw(p_category uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare c asa.categories; t asa.tournaments; ids uuid[]; n int; s int; why text; bad text := ''; ent record; r1 asa.players; r2 asa.players;
begin
  select * into c from asa.categories where id = p_category for update;
  if not found then raise exception 'That category was not found.'; end if;
  select * into t from asa.tournaments where id = c.tournament_id;
  perform asa._need_manager(t.id);
  if t.status in ('completed', 'cancelled') then raise exception 'This tournament is %.', t.status; end if;
  if c.draw_status <> 'none' then raise exception 'There is already a draw. Clear the draft draw first.'; end if;
  if exists (select 1 from asa.entries where category_id = p_category and status = 'pending') then
    raise exception 'Approve or reject the % pending registrations first.', (select count(*) from asa.entries where category_id = p_category and status = 'pending');
  end if;
  for ent in select * from asa.entries where category_id = p_category and status = 'approved' loop
    select * into r1 from asa.players where id = ent.player1_id;
    select * into r2 from asa.players where id = ent.player2_id;
    why := asa._entry_problem(c, t, r1, r2);
    if why is not null then bad := bad || ent.label || ': ' || why || ' '; end if;
  end loop;
  if bad <> '' then raise exception 'Not eligible: %', btrim(bad); end if;
  select array_agg(id order by seed nulls last, random()) into ids from asa.entries where category_id = p_category and status = 'approved';
  n := coalesce(array_length(ids, 1), 0);
  if n < 2 then raise exception 'A draw needs at least 2 approved entries.'; end if;

  if c.format = 'round_robin' then
    perform asa._round_robin(p_category, ids, null);
  elsif c.format = 'groups_knockout' then
    if n < c.group_count * 2 then raise exception '% groups need at least % entries (there are %).', c.group_count, c.group_count * 2, n; end if;
    for s in 1 .. c.group_count loop                                           -- snake order: 1 2 3 3 2 1 1 2 3 ... so groups are balanced by seed
      perform asa._round_robin(p_category,
        array(select ids[i] from generate_series(1, n) i
              where case when ((i - 1) / c.group_count) % 2 = 0 then (i - 1) % c.group_count + 1 else c.group_count - (i - 1) % c.group_count end = s
              order by i), s);
    end loop;
  else
    perform asa._knockout(p_category, ids);
  end if;
  update asa.categories set draw_status = 'draft', version = version + 1 where id = p_category;
  perform asa._log(t.id, null, 'draw_generated', null, jsonb_build_object('category', p_category, 'entries', n), '');
  return (select count(*) from asa.matches where category_id = p_category and kind <> 'extra');
end $$;

-- a draft draw has no scores yet, so it can be thrown away and made again
create or replace function asa.clear_draft_draw(p_category uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c asa.categories;
begin
  select * into c from asa.categories where id = p_category for update;
  if not found then raise exception 'That category was not found.'; end if;
  perform asa._need_manager(c.tournament_id);
  if c.draw_status <> 'draft' then raise exception 'Only a draft draw can be cleared. A published draw keeps its results.'; end if;
  delete from asa.matches where category_id = p_category and kind <> 'extra';
  update asa.categories set draw_status = 'none', version = version + 1 where id = p_category;
  perform asa._log(c.tournament_id, null, 'draw_cleared', null, jsonb_build_object('category', p_category), '');
end $$;

-- manual adjustment of a draft knockout draw: two entries change places
create or replace function asa.swap_entries(p_category uuid, p_a uuid, p_b uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c asa.categories;
begin
  select * into c from asa.categories where id = p_category for update;
  if not found then raise exception 'That category was not found.'; end if;
  perform asa._need_manager(c.tournament_id);
  if c.draw_status <> 'draft' then raise exception 'Places can only be swapped in a draft draw.'; end if;
  if (select count(distinct e) from asa.matches m, unnest(array[m.entry1_id, m.entry2_id]) e
      where m.category_id = p_category and m.kind <> 'extra' and e in (p_a, p_b)) <> 2 then
    raise exception 'Both entries must be in this draw.';
  end if;
  update asa.matches set
    entry1_id = case entry1_id when p_a then p_b when p_b then p_a else entry1_id end,
    entry2_id = case entry2_id when p_a then p_b when p_b then p_a else entry2_id end
  where category_id = p_category and kind <> 'extra';
  perform asa._log(c.tournament_id, null, 'draw_swapped', null, jsonb_build_object('category', p_category, 'a', p_a, 'b', p_b), '');
end $$;

create or replace function asa.publish_draw(p_category uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c asa.categories; t asa.tournaments; ent record; why text; bad text := ''; r1 asa.players; r2 asa.players;
begin
  select * into c from asa.categories where id = p_category for update;
  if not found then raise exception 'That category was not found.'; end if;
  select * into t from asa.tournaments where id = c.tournament_id;
  perform asa._need_manager(t.id);
  if c.draw_status <> 'draft' then raise exception 'Make a draft draw first.'; end if;
  for ent in select distinct e.* from asa.entries e join asa.matches m on e.id in (m.entry1_id, m.entry2_id) where m.category_id = p_category loop
    select * into r1 from asa.players where id = ent.player1_id;
    select * into r2 from asa.players where id = ent.player2_id;
    why := asa._entry_problem(c, t, r1, r2);
    if ent.status <> 'approved' then why := 'no longer approved'; end if;
    if why is not null then bad := bad || ent.label || ': ' || why || ' '; end if;
  end loop;
  if bad <> '' then raise exception 'Fix these before publishing: %', btrim(bad); end if;
  update asa.categories set draw_status = 'published', version = version + 1 where id = p_category;
  perform asa._log(t.id, null, 'draw_published', null, jsonb_build_object('category', p_category), '');
end $$;

-- groups then knockout: once every group match is finished, the top `advance` of each group go into a knockout.
-- Group winners are seeded first (best record first), then the others, each placed in the other half of the bracket
-- from their own group's winner, so teams from one group cannot meet again before the final.
-- Places still level after every tie-break are settled by seed, then by lot; any lot is written in the history.
create or replace function asa.advance_to_knockout(p_category uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare c asa.categories; unfinished int; n int; sz int; ord int[]; half_of int[]; winner_seed int[]; ids uuid[]; used boolean[];
        s int; pick int; nxt int := 0; lots text[] := '{}'; r record;
begin
  select * into c from asa.categories where id = p_category for update;
  if not found then raise exception 'That category was not found.'; end if;
  perform asa._need_manager(c.tournament_id);
  if c.format <> 'groups_knockout' then raise exception 'This category has no group stage.'; end if;
  if c.draw_status <> 'published' then raise exception 'Publish the draw first.'; end if;
  if exists (select 1 from asa.matches where category_id = p_category and kind = 'knockout') then raise exception 'The knockout is already made.'; end if;
  select count(*) into unfinished from asa.matches where category_id = p_category and kind = 'group' and status not in ('finished', 'cancelled');
  if unfinished > 0 then raise exception '% group matches are not finished yet.', unfinished; end if;

  select count(*) into n from generate_series(1, c.group_count) g(grp)
    cross join lateral (select s.entry_id from asa.standings(p_category, g.grp) s join asa.entries e on e.id = s.entry_id
                        where e.status = 'approved' order by s.rank limit c.advance) x;
  if n < 2 then raise exception 'Not enough entries go through to make a knockout.'; end if;
  sz := 1; while sz < n loop sz := sz * 2; end loop;
  ord := asa._seed_lines(sz);
  half_of := array_fill(0, array[sz]);
  for s in 1 .. sz loop half_of[ord[s]] := case when s <= sz / 2 then 1 else 2 end; end loop;
  ids := array_fill(null::uuid, array[n]); used := array_fill(false, array[n]); winner_seed := array_fill(0, array[c.group_count]);

  for r in
    with q as (
      select g.grp, s.entry_id, s.won, s.games_won - s.games_lost gd, s.points_won - s.points_lost pd,
             row_number() over (partition by g.grp order by s.rank, e.seed nulls last, random())::int place,
             count(*) over (partition by g.grp, s.rank) > 1 tied
      from generate_series(1, c.group_count) g(grp)
      cross join lateral asa.standings(p_category, g.grp) s
      join asa.entries e on e.id = s.entry_id
      where e.status = 'approved')                                              -- a team that withdrew does not go through
    select * from q where place <= c.advance order by place, won desc, gd desc, pd desc, grp
  loop
    if r.place = 1 then
      nxt := nxt + 1; pick := nxt; winner_seed[r.grp] := pick;
    else
      pick := null;
      for s in 1 .. n loop                                                      -- best free seed in the other half from their group winner
        if not used[s] and (winner_seed[r.grp] = 0 or half_of[s] <> half_of[winner_seed[r.grp]]) then pick := s; exit; end if;
      end loop;
      if pick is null then
        for s in 1 .. n loop if not used[s] then pick := s; exit; end if; end loop;
      end if;
    end if;
    ids[pick] := r.entry_id; used[pick] := true;
    if r.tied then lots := lots || format('group %s place %s', r.grp, r.place); end if;
  end loop;

  perform asa._knockout(p_category, ids);
  perform asa._log(c.tournament_id, null, 'knockout_made', null,
    jsonb_build_object('category', p_category, 'entries', n, 'level_after_tie_breaks', array_to_string(lots, ', ')), '');
  return (select count(*) from asa.matches where category_id = p_category and kind = 'knockout');
end $$;

-- ================================================================ match day
create or replace function asa._match(p_match uuid) returns asa.matches
language plpgsql security definer set search_path = '' as $$
declare mm asa.matches;
begin
  select * into mm from asa.matches where id = p_match for update;
  if not found then raise exception 'That match was not found.'; end if;
  if (select t.status from asa.tournaments t join asa.categories c on c.tournament_id = t.id where c.id = mm.category_id) = 'cancelled' then
    raise exception 'This tournament was cancelled.';
  end if;
  return mm;
end $$;

create or replace function asa._tournament_of(p_category uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select tournament_id from asa.categories where id = p_category;
$$;

create or replace function asa._rules_of(p_category uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(c.rules, t.rules) from asa.categories c join asa.tournaments t on t.id = c.tournament_id where c.id = p_category;
$$;

-- puts the winner of a finished knockout match into its place in the next round
create or replace function asa._advance(p_match uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare mm asa.matches; w uuid;
begin
  select * into mm from asa.matches where id = p_match;
  if mm.next_match_id is null or mm.winner_slot is null then return; end if;
  w := case mm.winner_slot when 1 then mm.entry1_id else mm.entry2_id end;
  update asa.matches set
    entry1_id = case when mm.next_slot = 1 then w else entry1_id end,
    entry2_id = case when mm.next_slot = 2 then w else entry2_id end,
    status = case when status = 'pending' and (case when mm.next_slot = 1 then w else entry1_id end) is not null
                                          and (case when mm.next_slot = 2 then w else entry2_id end) is not null then 'ready' else status end,
    version = version + 1, updated_at = now()
  where id = mm.next_match_id;
end $$;

-- clears a match that was played with a team that should not have been there, and everything after it that depended on it
create or replace function asa._reset(p_match uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare mm asa.matches;
begin
  select * into mm from asa.matches where id = p_match for update;
  if mm.status = 'finished' and mm.next_match_id is not null then
    perform asa._reset(mm.next_match_id, p_reason);                            -- later rounds first
    update asa.matches set entry1_id = case when mm.next_slot = 1 then null else entry1_id end,
                           entry2_id = case when mm.next_slot = 2 then null else entry2_id end,
                           status = 'pending', version = version + 1, updated_at = now()
    where id = mm.next_match_id;
  end if;
  if mm.status in ('in_progress', 'finished') then
    update asa.matches set games = '[]', outcome = null, winner_slot = null, started_at = null, finished_at = null,
           status = case when entry1_id is not null and entry2_id is not null then 'ready' else 'pending' end,
           version = version + 1, updated_at = now()
    where id = p_match;
    perform asa._log(asa._tournament_of(mm.category_id), p_match, 'reset',
      jsonb_build_object('games', mm.games, 'status', mm.status, 'outcome', mm.outcome, 'winner_slot', mm.winner_slot), null, p_reason);
  end if;
end $$;

-- the one place a match gets its final result (umpire finish, correction, walkover ...)
create or replace function asa._set_result(p_match uuid, p_games jsonb, p_outcome text, p_winner int, p_reason text, p_cascade boolean, p_action text)
returns int language plpgsql security definer set search_path = '' as $$
declare mm asa.matches; nx asa.matches; v int;
begin
  mm := asa._match(p_match);
  if mm.status = 'finished' and mm.winner_slot is distinct from p_winner and mm.next_match_id is not null then
    nx := asa._match(mm.next_match_id);
    if nx.status in ('in_progress', 'finished') then
      if p_cascade is not true then
        raise exception 'Changing the winner affects round % match %, which has already started. Confirm to reset it and every later match that depends on it.', nx.round, nx.position
          using errcode = 'PT409', hint = 'needs_cascade';
      end if;
      perform asa._reset(nx.id, p_reason);
    end if;
  end if;
  update asa.matches set games = p_games, status = 'finished', outcome = p_outcome, winner_slot = p_winner,
         started_at = coalesce(started_at, now()), finished_at = now(), version = version + 1, updated_at = now()
  where id = p_match returning version into v;
  perform asa._log(asa._tournament_of(mm.category_id), p_match, p_action,
    jsonb_build_object('games', mm.games, 'status', mm.status, 'outcome', mm.outcome, 'winner_slot', mm.winner_slot),
    jsonb_build_object('games', p_games, 'outcome', p_outcome, 'winner_slot', p_winner), p_reason);
  if mm.status <> 'finished' or mm.winner_slot is distinct from p_winner then perform asa._advance(p_match); end if;
  return v;
end $$;

-- live scoring by the assigned umpire (or an organizer). p_finish = true ends the match; it must be complete.
-- Returns the new version, to send with the next save.
create or replace function asa.save_score(p_match uuid, p_games jsonb, p_version int, p_finish boolean default false) returns int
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
  st := asa.match_state(p_games, asa._rules_of(mm.category_id));
  if not (st ->> 'ok')::boolean then raise exception '%', st ->> 'error'; end if;
  if p_finish then
    if not (st ->> 'complete')::boolean then raise exception 'The match is not over yet.'; end if;
    return asa._set_result(p_match, p_games, 'played', (st ->> 'winner')::int, '', false, 'finish');
  end if;
  update asa.matches set games = p_games, status = 'in_progress', started_at = coalesce(started_at, now()), version = version + 1, updated_at = now()
  where id = p_match returning version into v;
  perform asa._log(c.tournament_id, p_match, 'score', jsonb_build_object('games', mm.games), jsonb_build_object('games', p_games), '');
  return v;
end $$;

-- organizers: change a finished result. A reason is required. If the winner changes and the next match has
-- already started, nothing happens unless p_cascade = true, which resets that match and the ones after it.
create or replace function asa.correct_result(p_match uuid, p_games jsonb, p_reason text, p_version int, p_cascade boolean default false) returns int
language plpgsql security definer set search_path = '' as $$
declare mm asa.matches; st jsonb;
begin
  mm := asa._match(p_match);
  perform asa._need_manager(asa._tournament_of(mm.category_id));
  if mm.status <> 'finished' then raise exception 'Only a finished match can be corrected.'; end if;
  if btrim(coalesce(p_reason, '')) = '' then raise exception 'Give a reason for the correction.'; end if;
  perform asa._check_version(mm.version, p_version);
  st := asa.match_state(p_games, asa._rules_of(mm.category_id));
  if not (st ->> 'ok')::boolean then raise exception '%', st ->> 'error'; end if;
  if not (st ->> 'complete')::boolean then raise exception 'Enter the complete result.'; end if;
  return asa._set_result(p_match, p_games, 'played', (st ->> 'winner')::int, p_reason, p_cascade, 'correct');
end $$;

-- organizers: a walkover, retirement or disqualification. A walkover has no games; the others keep the games played so far.
create or replace function asa.record_outcome(p_match uuid, p_outcome text, p_winner int, p_reason text, p_version int, p_cascade boolean default false) returns int
language plpgsql security definer set search_path = '' as $$
declare mm asa.matches;
begin
  mm := asa._match(p_match);
  perform asa._need_manager(asa._tournament_of(mm.category_id));
  if p_outcome is null or p_outcome not in ('walkover', 'retired', 'disqualified') then raise exception 'Choose walkover, retired or disqualified.'; end if;
  if p_winner is null or p_winner not in (1, 2) then raise exception 'Choose which side wins.'; end if;
  if mm.entry1_id is null or mm.entry2_id is null then raise exception 'This match is still waiting for its players.'; end if;
  if btrim(coalesce(p_reason, '')) = '' then raise exception 'Give a reason.'; end if;
  perform asa._check_version(mm.version, p_version);
  if mm.kind <> 'extra' and (select draw_status from asa.categories where id = mm.category_id) <> 'published' then raise exception 'Publish the draw first.'; end if;
  return asa._set_result(p_match, case when p_outcome = 'walkover' then '[]'::jsonb else mm.games end, p_outcome, p_winner, p_reason, p_cascade, p_outcome);
end $$;

-- organizers: who umpires a match (null = nobody). The umpire is added to the tournament's staff.
create or replace function asa.assign_umpire(p_match uuid, p_user uuid, p_version int) returns int
language plpgsql security definer set search_path = '' as $$
declare mm asa.matches; t uuid; v int;
begin
  mm := asa._match(p_match);
  t := asa._tournament_of(mm.category_id);
  perform asa._need_manager(t);
  perform asa._check_version(mm.version, p_version);
  if mm.kind <> 'extra' and (select draw_status from asa.categories where id = mm.category_id) <> 'published' then raise exception 'Publish the draw first.'; end if;
  if p_user is not null then
    if not exists (select 1 from public.staff s where s.user_id = p_user and s.status = 'approved') then
      raise exception 'That person is not approved staff yet.';
    end if;
    insert into asa.tournament_staff (tournament_id, user_id, role) values (t, p_user, 'umpire') on conflict do nothing;
  end if;
  update asa.matches set umpire_id = p_user, version = version + 1, updated_at = now() where id = p_match returning version into v;
  perform asa._log(t, p_match, 'umpire', jsonb_build_object('umpire', mm.umpire_id), jsonb_build_object('umpire', p_user), '');
  return v;
end $$;

-- organizers: court and start time. Refused when the court or one of the teams is already busy within one match length.
create or replace function asa.schedule_match(p_match uuid, p_court text, p_at timestamptz, p_version int) returns int
language plpgsql security definer set search_path = '' as $$
declare mm asa.matches; t asa.tournaments; v int; clash text;
begin
  mm := asa._match(p_match);
  select * into t from asa.tournaments where id = asa._tournament_of(mm.category_id);
  perform asa._need_manager(t.id);
  perform asa._check_version(mm.version, p_version);
  if mm.kind <> 'extra' and (select draw_status from asa.categories where id = mm.category_id) <> 'published' then raise exception 'Publish the draw first.'; end if;
  if mm.status = 'finished' then raise exception 'This match is already finished.'; end if;
  if p_at is not null then
    select coalesce(e1.label, 'TBD') || ' vs ' || coalesce(e2.label, 'TBD') into clash
    from asa.matches o join asa.categories c on c.id = o.category_id
    left join asa.entries e1 on e1.id = o.entry1_id left join asa.entries e2 on e2.id = o.entry2_id
    where c.tournament_id = t.id and o.id <> p_match and o.status <> 'cancelled' and o.archived_at is null and o.scheduled_at is not null
      and abs(extract(epoch from o.scheduled_at - p_at)) < t.match_minutes * 60
      and ((p_court is not null and o.court = p_court)
        or o.entry1_id in (mm.entry1_id, mm.entry2_id) or o.entry2_id in (mm.entry1_id, mm.entry2_id))
    limit 1;
    if clash is not null then raise exception 'That clashes with % at the same time.', clash using errcode = 'PT409', hint = 'clash'; end if;
  end if;
  update asa.matches set court = p_court, scheduled_at = p_at, version = version + 1, updated_at = now() where id = p_match returning version into v;
  perform asa._log(t.id, p_match, 'scheduled', jsonb_build_object('court', mm.court, 'at', mm.scheduled_at), jsonb_build_object('court', p_court, 'at', p_at), '');
  return v;
end $$;

-- friendly matches outside the draw. Removing one only archives it, and never touches official matches.
create or replace function asa.create_extra_match(p_category uuid, p_entry1 uuid, p_entry2 uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare id uuid; t uuid := asa._tournament_of(p_category);
begin
  if (select status from asa.tournaments where tournaments.id = t) = 'cancelled' then raise exception 'This tournament was cancelled.'; end if;
  perform asa._need_manager(t);
  if p_entry1 = p_entry2 or (select count(*) from asa.entries where entries.id in (p_entry1, p_entry2) and category_id = p_category and status = 'approved') <> 2 then
    raise exception 'Choose two different approved entries from this category.';
  end if;
  insert into asa.matches (category_id, kind, round, position, entry1_id, entry2_id, status)
  values (p_category, 'extra', 0, coalesce((select max(position) + 1 from asa.matches where category_id = p_category and kind = 'extra'), 1), p_entry1, p_entry2, 'ready')
  returning matches.id into id;
  perform asa._log(t, id, 'extra_created', null, null, '');
  return id;
end $$;

drop function if exists asa.archive_extra_match(uuid, text);
create or replace function asa.archive_extra_match(p_match uuid, p_reason text, p_version int) returns void
language plpgsql security definer set search_path = '' as $$
declare mm asa.matches;
begin
  mm := asa._match(p_match);
  perform asa._need_manager(asa._tournament_of(mm.category_id));
  if mm.kind <> 'extra' then
    raise exception 'Only extra matches can be removed. An official match keeps its result: record a walkover or a correction instead.';
  end if;
  perform asa._check_version(mm.version, p_version);
  update asa.matches set archived_at = now(), version = version + 1, updated_at = now() where id = p_match;
  perform asa._log(asa._tournament_of(mm.category_id), p_match, 'extra_archived', null, null, coalesce(p_reason, ''));
end $$;

-- the signed-in umpire's matches that can still be played
drop function if exists asa.my_matches();
create or replace function asa.my_matches()
returns table (match_id uuid, tournament text, category text, kind text, group_no int, round int, match_no int, court text, scheduled_at timestamptz,
               status text, games jsonb, version int, side1 text, side2 text, rules jsonb)
language sql stable security definer set search_path = '' as $$
  select m.id, t.name, c.name, m.kind, m.group_no, m.round, m.position, m.court, m.scheduled_at, m.status, m.games, m.version,
         e1.label, e2.label, coalesce(c.rules, t.rules)
  from asa.matches m join asa.categories c on c.id = m.category_id join asa.tournaments t on t.id = c.tournament_id
  left join asa.entries e1 on e1.id = m.entry1_id left join asa.entries e2 on e2.id = m.entry2_id
  where m.umpire_id = (select auth.uid()) and public.is_staff() and m.status in ('ready', 'in_progress') and m.archived_at is null
    and (m.kind = 'extra' or c.draw_status = 'published')
  order by m.scheduled_at nulls last, m.round, m.position;
$$;

-- ================================================================ results (worked out from the matches, never stored separately)
-- round-robin table (p_group: one group of a groups-then-knockout category; null = all group matches). Ranking: wins, then wins among the tied entries (head to head), then game difference, then point difference.
-- A walkover counts as a win with no games or points. Runs with the caller's rights, so it shows only what they may see.
drop function if exists asa.standings(uuid);
create or replace function asa.standings(p_category uuid, p_group int default null)
returns table (rank int, entry_id uuid, label text, played int, won int, lost int, games_won int, games_lost int, points_won int, points_lost int)
language sql stable set search_path = '' as $$
  with m as (select * from asa.matches where category_id = p_category and kind = 'group' and (p_group is null or group_no = p_group)),
  r as (select coalesce(c.rules, t.rules) rules from asa.categories c join asa.tournaments t on t.id = c.tournament_id where c.id = p_category),
  sides as (
    select entry1_id e, entry2_id o, winner_slot = 1 w, games, 0 mi, 1 oi, 1 me from m where status = 'finished'
    union all
    select entry2_id, entry1_id, winner_slot = 2, games, 1, 0, 2 from m where status = 'finished'),
  per as (
    select s.e, s.o, s.w,
           (select count(*) from jsonb_array_elements(s.games) g where asa.game_state((g ->> 0)::int, (g ->> 1)::int, (select rules from r)) = s.me)::int gw,
           (select count(*) from jsonb_array_elements(s.games) g where asa.game_state((g ->> 0)::int, (g ->> 1)::int, (select rules from r)) = 3 - s.me)::int gl,
           (select coalesce(sum((g ->> s.mi)::int), 0) from jsonb_array_elements(s.games) g)::int pw,
           (select coalesce(sum((g ->> s.oi)::int), 0) from jsonb_array_elements(s.games) g)::int pl
    from sides s),
  everyone as (select entry1_id e from m union select entry2_id from m),
  tot as (
    select x.e, count(p.e)::int played, count(*) filter (where p.w)::int won, count(*) filter (where not p.w)::int lost,
           coalesce(sum(p.gw), 0)::int gw, coalesce(sum(p.gl), 0)::int gl, coalesce(sum(p.pw), 0)::int pw, coalesce(sum(p.pl), 0)::int pl
    from everyone x left join per p on p.e = x.e where x.e is not null group by x.e),
  h2h as (
    select p.e, count(*) filter (where p.w)::int hw from per p join tot a on a.e = p.e join tot b on b.e = p.o where a.won = b.won group by p.e)
  select rank() over (order by t.won desc, coalesce(h.hw, 0) desc, t.gw - t.gl desc, t.pw - t.pl desc)::int,
         t.e, en.label, t.played, t.won, t.lost, t.gw, t.gl, t.pw, t.pl
  from tot t join asa.entries en on en.id = t.e left join h2h h on h.e = t.e
  order by 1, en.label;
$$;

-- places 1-3 of a category, worked out from the finished matches, so the champion always agrees with the results.
-- Knockout: winner and loser of the final, both losing semifinalists share 3rd. Round robin: the table once every match is done.
create or replace function asa.podium(p_category uuid)
returns table (place int, entry_id uuid, label text)
language plpgsql stable set search_path = '' as $$
declare c asa.categories; fin int;
begin
  select * into c from asa.categories where id = p_category;
  if not found then return; end if;
  if c.format = 'round_robin' then
    if exists (select 1 from asa.matches where category_id = p_category and kind = 'group' and status not in ('finished', 'cancelled'))
       or not exists (select 1 from asa.matches where category_id = p_category and kind = 'group') then return; end if;
    return query select s.rank, s.entry_id, s.label from asa.standings(p_category) s where s.rank <= 3;
    return;
  end if;
  select max(round) into fin from asa.matches where category_id = p_category and kind = 'knockout';
  return query
    select x.place, x.e, en.label from (
      select 1 place, case winner_slot when 1 then entry1_id else entry2_id end e from asa.matches
        where category_id = p_category and kind = 'knockout' and round = fin and status = 'finished'
      union all
      select 2, case winner_slot when 1 then entry2_id else entry1_id end from asa.matches
        where category_id = p_category and kind = 'knockout' and round = fin and status = 'finished'
      union all
      select 3, case winner_slot when 1 then entry2_id else entry1_id end from asa.matches
        where category_id = p_category and kind = 'knockout' and round = fin - 1 and status = 'finished'
          and exists (select 1 from asa.matches f where f.category_id = p_category and f.kind = 'knockout' and f.round = fin and f.status = 'finished')
    ) x join asa.entries en on en.id = x.e
    order by x.place, en.label;
end $$;

-- ================================================================ match day helpers
-- venue check-in: any staff member of the tournament marks a registration as arrived (or not)
create or replace function asa.check_in(p_entry uuid, p_arrived boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare e asa.entries; t uuid;
begin
  select * into e from asa.entries where id = p_entry for update;
  if not found then raise exception 'That registration was not found.'; end if;
  t := asa._tournament_of(e.category_id);
  if not asa.can_see(t) then raise exception 'Only staff of this tournament can check players in.' using errcode = 'PT403'; end if;
  if e.status <> 'approved' then raise exception 'Only approved registrations can check in.'; end if;
  update asa.entries set checked_in_at = case when p_arrived then coalesce(checked_in_at, now()) end where id = p_entry;
  perform asa._log(t, null, case when p_arrived then 'checked_in' else 'check_in_undone' end, null, jsonb_build_object('entry', p_entry), '');
end $$;

-- approved staff who can be given matches to umpire (for the organizers of tournament t)
create or replace function asa.list_umpires(t uuid) returns table (user_id uuid, email text, role text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform asa._need_manager(t);
  return query select s.user_id, s.email, s.role from public.staff s where s.status = 'approved' order by s.role = 'umpire' desc, s.email;
end $$;

-- ID photos (private bucket "id-photos"). Uploads and links are made by the website's server with the service key.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('id-photos', 'id-photos', false, 6291456, array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

-- photos whose keep-until date has passed (the server deletes the files, then calls asa.forget_photos)
create or replace function asa.photos_to_delete() returns table (player_id uuid, path text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.id_photo_path from asa.players p where p.id_photo_path is not null and p.photo_delete_after < current_date;
$$;
create or replace function asa.forget_photos(p_players uuid[]) returns void
language sql security definer set search_path = '' as $$
  update asa.players set id_photo_path = null where id = any (p_players);
$$;

-- ================================================================ 3. Open Play (casual court rotation)
-- Staff run a session: players join a waiting line, and each free court takes the players who have played least
-- and waited longest. Anyone with the link can watch the board (names only).
create table if not exists asa.open_play_sessions (
  id                uuid primary key default gen_random_uuid(),
  name              text not null check (length(btrim(name)) between 2 and 80),
  courts            int not null default 4 check (courts between 1 and 20),
  players_per_court int not null default 4 check (players_per_court in (2, 4)),
  status            text not null default 'open' check (status in ('open', 'closed')),
  created_by        uuid references auth.users (id) on delete set null,
  created_at        timestamptz not null default now()
);
create table if not exists asa.open_play_players (
  id             uuid primary key default gen_random_uuid(),
  session_id     uuid not null references asa.open_play_sessions (id) on delete cascade,
  name           text not null check (length(btrim(name)) between 1 and 60),
  status         text not null default 'waiting' check (status in ('waiting', 'playing', 'resting', 'left')),
  games_played   int not null default 0,
  waiting_since  timestamptz not null default now(),
  unique (session_id, name)
);
create table if not exists asa.open_play_games (
  id           uuid primary key default gen_random_uuid(),
  session_id   uuid not null references asa.open_play_sessions (id) on delete cascade,
  court        int not null,
  players      uuid[] not null,
  started_at   timestamptz not null default now(),
  finished_at  timestamptz
);
create unique index if not exists open_play_court_busy on asa.open_play_games (session_id, court) where finished_at is null;

alter table asa.open_play_sessions enable row level security;
alter table asa.open_play_players enable row level security;
alter table asa.open_play_games enable row level security;
drop policy if exists read_op_sessions on asa.open_play_sessions;
create policy read_op_sessions on asa.open_play_sessions for select to anon, authenticated using (true);
drop policy if exists read_op_players on asa.open_play_players;
create policy read_op_players on asa.open_play_players for select to anon, authenticated using (status <> 'left');
drop policy if exists read_op_games on asa.open_play_games;
create policy read_op_games on asa.open_play_games for select to anon, authenticated using (true);
grant select on asa.open_play_sessions, asa.open_play_players, asa.open_play_games to anon, authenticated;
grant all on asa.open_play_sessions, asa.open_play_players, asa.open_play_games to service_role;
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'asa' and tablename = 'open_play_players') then
      alter publication supabase_realtime add table asa.open_play_players, asa.open_play_games;
    end if;
  end if;
end $$;

create or replace function asa._need_staff() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'Only approved staff can run Open Play.' using errcode = 'PT403'; end if;
end $$;

create or replace function asa.op_create_session(p_name text, p_courts int, p_per_court int default 4) returns uuid
language plpgsql security definer set search_path = '' as $$
declare id uuid;
begin
  perform asa._need_staff();
  insert into asa.open_play_sessions (name, courts, players_per_court, created_by) values (btrim(p_name), p_courts, p_per_court, (select auth.uid()))
  returning open_play_sessions.id into id;
  return id;
end $$;

create or replace function asa.op_add_player(p_session uuid, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare id uuid;
begin
  perform asa._need_staff();
  if (select status from asa.open_play_sessions where open_play_sessions.id = p_session) is distinct from 'open' then raise exception 'This session is closed.'; end if;
  insert into asa.open_play_players (session_id, name) values (p_session, btrim(p_name))
  on conflict (session_id, name) do update set status = 'waiting', waiting_since = now() where open_play_players.status = 'left'
  returning open_play_players.id into id;
  if id is null then raise exception '% is already in this session.', btrim(p_name); end if;
  return id;
end $$;

-- rest (skip turns), back (join the line again) or leave
create or replace function asa.op_set_player(p_player uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare pl asa.open_play_players;
begin
  perform asa._need_staff();
  select * into pl from asa.open_play_players where id = p_player for update;
  if not found then raise exception 'That player was not found.'; end if;
  if p_status is null or p_status not in ('waiting', 'resting', 'left') then raise exception 'Choose waiting, resting or left.'; end if;
  if pl.status = 'playing' then raise exception '% is on court. Finish the game first.', pl.name; end if;
  update asa.open_play_players set status = p_status, waiting_since = case when p_status = 'waiting' then now() else waiting_since end where id = p_player;
end $$;

-- the next game on a free court: whoever has played least, then waited longest
create or replace function asa.op_start_game(p_session uuid, p_court int) returns uuid
language plpgsql security definer set search_path = '' as $$
declare s asa.open_play_sessions; who uuid[]; id uuid;
begin
  perform asa._need_staff();
  select * into s from asa.open_play_sessions where open_play_sessions.id = p_session for update;
  if not found or s.status <> 'open' then raise exception 'This session is not open.'; end if;
  if p_court is null or p_court not between 1 and s.courts then raise exception 'Choose a court from 1 to %.', s.courts; end if;
  if exists (select 1 from asa.open_play_games g where g.session_id = p_session and g.court = p_court and g.finished_at is null) then
    raise exception 'Court % is still playing.', p_court;
  end if;
  select array_agg(x.id) into who from (
    select p.id from asa.open_play_players p where p.session_id = p_session and p.status = 'waiting'
    order by p.games_played, p.waiting_since, p.id limit s.players_per_court for update) x;
  if coalesce(array_length(who, 1), 0) < s.players_per_court then
    raise exception 'Not enough players waiting (% needed).', s.players_per_court;
  end if;
  update asa.open_play_players set status = 'playing' where open_play_players.id = any (who);
  insert into asa.open_play_games (session_id, court, players) values (p_session, p_court, who) returning open_play_games.id into id;
  return id;
end $$;

create or replace function asa.op_finish_game(p_game uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare g asa.open_play_games;
begin
  perform asa._need_staff();
  select * into g from asa.open_play_games where id = p_game for update;
  if not found or g.finished_at is not null then raise exception 'That game is not on court.'; end if;
  update asa.open_play_games set finished_at = now() where id = p_game;
  update asa.open_play_players set status = 'waiting', games_played = games_played + 1, waiting_since = now()
  where id = any (g.players) and status = 'playing';
end $$;

create or replace function asa.op_close_session(p_session uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform asa._need_staff();
  update asa.open_play_games set finished_at = now() where session_id = p_session and finished_at is null;
  update asa.open_play_sessions set status = 'closed' where id = p_session;
end $$;

-- ================================================================ who can call what
revoke all on all functions in schema asa from public, anon, authenticated;
grant execute on function asa.rules_ok(jsonb), asa.game_state(int, int, jsonb), asa.match_state(jsonb, jsonb),
  asa.can_manage(uuid), asa.can_see(uuid), asa.standings(uuid, int), asa.podium(uuid) to anon, authenticated;
grant execute on function
  asa.create_tournament(jsonb), asa.update_tournament(uuid, jsonb, int), asa.set_tournament_status(uuid, text, int, text),
  asa.set_tournament_staff(uuid, uuid, text), asa.save_category(uuid, uuid, jsonb, int), asa.add_entry(uuid, jsonb, jsonb),
  asa.decide_entry(uuid, text, int, text), asa.set_seed(uuid, int, int), asa.list_entries(uuid),
  asa.generate_draw(uuid), asa.clear_draft_draw(uuid), asa.swap_entries(uuid, uuid, uuid), asa.publish_draw(uuid),
  asa.save_score(uuid, jsonb, int, boolean), asa.correct_result(uuid, jsonb, text, int, boolean),
  asa.record_outcome(uuid, text, int, text, int, boolean), asa.assign_umpire(uuid, uuid, int), asa.schedule_match(uuid, text, timestamptz, int),
  asa.create_extra_match(uuid, uuid, uuid), asa.archive_extra_match(uuid, text, int), asa.my_matches(),
  asa.advance_to_knockout(uuid), asa.check_in(uuid, boolean), asa.list_umpires(uuid),
  asa.op_create_session(text, int, int), asa.op_add_player(uuid, text), asa.op_set_player(uuid, text),
  asa.op_start_game(uuid, int), asa.op_finish_game(uuid), asa.op_close_session(uuid) to authenticated;
-- the website's server only (service key): public registration, ID photo clean-up
grant execute on all functions in schema asa to service_role;

-- ---------------------------------------------------------------------
-- Make yourself the administrator (once). Create your account first: Supabase -> Authentication -> Users ->
-- Add user (tick Auto Confirm User). Then put your email below and run these lines on their own.
-- ---------------------------------------------------------------------
-- insert into public.staff (user_id, email, role, status, asked_role)
-- select id, email, 'admin', 'approved', 'admin' from auth.users where email = 'PUT-YOUR-EMAIL-HERE'
-- on conflict (user_id) do update set role = 'admin', status = 'approved';

