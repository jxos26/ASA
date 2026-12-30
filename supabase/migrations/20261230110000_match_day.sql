-- Match day: no clashes, one person across entries, check-in per player, rest and latest start, fee amounts.
--
-- 1. A person is "name + birth date" (asa._person_key). The same person in three categories is one person for clashes,
--    rest and check-in. (Players stay one row per registration; this key joins them.)
-- 2. No clashes: a court never has two matches at once, and a person never plays two matches at once, across categories.
--    Checked when a match gets a court or a time (schedule_match, the auto-schedule, Match Control). Never checked when a
--    result moves a winner on, so saving a score can never be blocked.
-- 3. Check-in per player (asa.arrivals). An entry counts as arrived when all its players are.
-- 4. Rest between a player's matches (slots), longer for juniors if wanted, and the latest start per age group.
-- 5. Fees as numbers: what a player pays in total for 1, 2, 3 entries, and the amount recorded per entry.

create or replace function asa._person_key(p_name text, p_birth date) returns text
language sql immutable as $$
  select lower(regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g')) || '|' || coalesce(to_char(p_birth, 'YYYY-MM-DD'), '');
$$;

-- what clashes with match p_match at court p_court and time p_at, in words, or null
create or replace function asa._clash(p_match uuid, p_court text, p_at timestamptz) returns text
language sql stable security definer set search_path = '' as $$
  with me as (
    select m.id, m.entry1_id, m.entry2_id, c.tournament_id, make_interval(mins => t.match_minutes) len
    from asa.matches m join asa.categories c on c.id = m.category_id join asa.tournaments t on t.id = c.tournament_id where m.id = p_match),
  mine as (
    select asa._person_key(p.full_name, p.birth_date) k from me
    join asa.entries e on e.id in (me.entry1_id, me.entry2_id) join asa.players p on p.id in (e.player1_id, e.player2_id)),
  others as (
    select o.id, o.court, o.entry1_id, o.entry2_id, o.scheduled_at, cat.name cat from me, asa.matches o join asa.categories cat on cat.id = o.category_id
    where cat.tournament_id = me.tournament_id and o.id <> me.id and o.archived_at is null and o.status in ('pending', 'ready', 'in_progress')
      and o.scheduled_at is not null and o.scheduled_at < p_at + me.len and p_at < o.scheduled_at + me.len)
  select coalesce(
    (select 'Court ' || btrim(p_court) || ' already has ' || coalesce(e1.label, 'a match') || ' vs ' || coalesce(e2.label, 'to be decided')
            || ' at ' || to_char(o.scheduled_at at time zone 'Asia/Manila', 'HH12:MI AM') || '.'
     from others o left join asa.entries e1 on e1.id = o.entry1_id left join asa.entries e2 on e2.id = o.entry2_id
     where nullif(btrim(p_court), '') is not null and btrim(o.court) = btrim(p_court) order by o.scheduled_at limit 1),
    (select p.full_name || ' already plays at ' || to_char(o.scheduled_at at time zone 'Asia/Manila', 'HH12:MI AM') || ' (' || o.cat || ').'
     from others o join asa.entries e on e.id in (o.entry1_id, o.entry2_id) join asa.players p on p.id in (e.player1_id, e.player2_id)
     where asa._person_key(p.full_name, p.birth_date) in (select k from mine) order by o.scheduled_at limit 1));
$$;

-- checked at the end of the change, on the match as it is then (so the auto-schedule can swap two matches)
create or replace function asa._no_clash() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m asa.matches; why text;
begin
  select * into m from asa.matches where id = new.id;
  if not found or m.archived_at is not null or m.scheduled_at is null or m.status not in ('pending', 'ready', 'in_progress') then return null; end if;
  why := asa._clash(m.id, m.court, m.scheduled_at);
  if why is not null then raise exception 'That clashes: %', why using errcode = 'PT409', hint = 'clash'; end if;
  return null;
end $$;
drop trigger if exists no_clash on asa.matches;
create constraint trigger no_clash after insert or update of court, scheduled_at on asa.matches
  deferrable initially deferred for each row execute function asa._no_clash();

-- schedule_match: the same, with the clash message before saving (finished matches no longer count)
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
    clash := asa._clash(p_match, p_court, p_at);
    if clash is not null then raise exception 'That clashes: %', clash using errcode = 'PT409', hint = 'clash'; end if;
  end if;
  update asa.matches set court = nullif(btrim(p_court), ''), scheduled_at = p_at, version = version + 1, updated_at = now() where id = p_match returning version into v;
  perform asa._log(t.id, p_match, 'scheduled', jsonb_build_object('court', mm.court, 'at', mm.scheduled_at), jsonb_build_object('court', p_court, 'at', p_at), '');
  return v;
end $$;

-- everyone in the tournament's registrations, one row per person and entry, with their arrival
create table if not exists asa.arrivals (
  tournament_id uuid not null references asa.tournaments (id) on delete cascade,
  person_key    text not null,
  arrived_at    timestamptz not null default now(),
  marked_by     uuid,
  primary key (tournament_id, person_key)
);
alter table asa.arrivals enable row level security;      -- read and changed only through the functions below

create or replace function asa.entry_people(p_tournament uuid)
returns table (entry_id uuid, person_key text, full_name text, birth_date date, arrived_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform asa._need_manager(p_tournament);
  return query
    select e.id, asa._person_key(p.full_name, p.birth_date), p.full_name, p.birth_date, a.arrived_at
    from asa.entries e join asa.categories c on c.id = e.category_id
    join asa.players p on p.id in (e.player1_id, e.player2_id)
    left join asa.arrivals a on a.tournament_id = p_tournament and a.person_key = asa._person_key(p.full_name, p.birth_date)
    where c.tournament_id = p_tournament and e.status in ('pending', 'approved', 'waitlisted');
end $$;

-- an entry is arrived when every player in it is
create or replace function asa._sync_arrivals(p_tournament uuid) returns void
language sql security definer set search_path = '' as $$
  update asa.entries e set checked_in_at = case when not exists (
      select 1 from asa.players p where p.id in (e.player1_id, e.player2_id)
        and not exists (select 1 from asa.arrivals a where a.tournament_id = p_tournament and a.person_key = asa._person_key(p.full_name, p.birth_date)))
    then coalesce(e.checked_in_at, now()) end
  from asa.categories c where c.id = e.category_id and c.tournament_id = p_tournament and e.status = 'approved';
$$;

create or replace function asa.check_in_person(p_tournament uuid, p_key text, p_arrived boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not asa.can_see(p_tournament) then raise exception 'Only staff of this tournament can check players in.' using errcode = 'PT403'; end if;
  if p_arrived then
    insert into asa.arrivals (tournament_id, person_key, marked_by) values (p_tournament, p_key, (select auth.uid())) on conflict do nothing;
  else
    delete from asa.arrivals where tournament_id = p_tournament and person_key = p_key;
  end if;
  perform asa._sync_arrivals(p_tournament);
  perform asa._log(p_tournament, null, case when p_arrived then 'checked_in' else 'check_in_undone' end, null, jsonb_build_object('person', p_key), '');
end $$;

-- the category page's "Mark arrived": checks in (or out) every player of the entry
create or replace function asa.check_in(p_entry uuid, p_arrived boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare e asa.entries; t uuid; k text;
begin
  select * into e from asa.entries where id = p_entry;
  if not found then raise exception 'That registration was not found.'; end if;
  t := asa._tournament_of(e.category_id);
  if not asa.can_see(t) then raise exception 'Only staff of this tournament can check players in.' using errcode = 'PT403'; end if;
  if e.status <> 'approved' then raise exception 'Only approved registrations can check in.'; end if;
  for k in select asa._person_key(p.full_name, p.birth_date) from asa.players p where p.id in (e.player1_id, e.player2_id) loop
    if p_arrived then insert into asa.arrivals (tournament_id, person_key, marked_by) values (t, k, (select auth.uid())) on conflict do nothing;
    else delete from asa.arrivals where tournament_id = t and person_key = k; end if;
  end loop;
  perform asa._sync_arrivals(t);
  perform asa._log(t, null, case when p_arrived then 'checked_in' else 'check_in_undone' end, null, jsonb_build_object('entry', p_entry), '');
end $$;

-- keep the arrivals already marked per entry
insert into asa.arrivals (tournament_id, person_key, arrived_at)
select c.tournament_id, asa._person_key(p.full_name, p.birth_date), min(e.checked_in_at)
from asa.entries e join asa.categories c on c.id = e.category_id join asa.players p on p.id in (e.player1_id, e.player2_id)
where e.checked_in_at is not null group by 1, 2
on conflict do nothing;

-- rest, latest start and fees
alter table asa.tournaments
  add column if not exists rest_slots int not null default 1 check (rest_slots between 0 and 6),
  add column if not exists junior_rest_slots int not null default 1 check (junior_rest_slots between 0 and 6),
  add column if not exists latest_start jsonb not null default '{}',
  add column if not exists fee_totals int[] not null default '{}';
alter table asa.entries add column if not exists amount_paid int not null default 0 check (amount_paid between 0 and 1000000);

create or replace function asa.set_tournament_extras(p_id uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform asa._need_manager(p_id);
  if p ? 'latest_start' and jsonb_typeof(p -> 'latest_start') <> 'object' then raise exception 'The latest start times are not valid.'; end if;
  if p ? 'fee_totals' and (jsonb_typeof(p -> 'fee_totals') <> 'array' or jsonb_array_length(p -> 'fee_totals') > 6) then raise exception 'The fees are not valid.'; end if;
  update asa.tournaments set
    rest_slots        = case when p ? 'rest_slots' then (p ->> 'rest_slots')::int else rest_slots end,
    junior_rest_slots = case when p ? 'junior_rest_slots' then (p ->> 'junior_rest_slots')::int else junior_rest_slots end,
    latest_start      = case when p ? 'latest_start' then p -> 'latest_start' else latest_start end,
    fee_totals        = case when p ? 'fee_totals' then array(select x::int from jsonb_array_elements_text(p -> 'fee_totals') x) else fee_totals end,
    updated_at = now()
  where id = p_id;
  perform asa._log(p_id, null, 'tournament_updated', null, p, '');
end $$;

create or replace function asa.record_payment(p_entry uuid, p_status text, p_amount int) returns void
language plpgsql security definer set search_path = '' as $$
declare t uuid;
begin
  select c.tournament_id into t from asa.entries e join asa.categories c on c.id = e.category_id where e.id = p_entry;
  if t is null then raise exception 'That registration was not found.'; end if;
  perform asa._need_manager(t);
  if p_status not in ('unpaid', 'paid', 'waived') then raise exception 'Choose paid, unpaid or waived.'; end if;
  if p_amount is null or p_amount < 0 then raise exception 'Write the amount received in pesos (0 if nothing yet).'; end if;
  update asa.entries set payment_status = p_status, amount_paid = p_amount where id = p_entry;
  perform asa._log(t, null, 'payment', null, jsonb_build_object('entry', p_entry, 'payment', p_status, 'amount', p_amount), '');
end $$;

-- what the staff pages read of the new settings (the tournament columns the public site reads stay the same)
create or replace function asa.tournament_extras(p_id uuid)
returns table (rest_slots int, junior_rest_slots int, latest_start jsonb, fee_totals int[])
language plpgsql stable security definer set search_path = '' as $$
begin
  perform asa._need_manager(p_id);
  return query select t.rest_slots, t.junior_rest_slots, t.latest_start, t.fee_totals from asa.tournaments t where t.id = p_id;
end $$;

create or replace function asa.entry_payments(p_tournament uuid) returns table (entry_id uuid, amount_paid int)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform asa._need_manager(p_tournament);
  return query select e.id, e.amount_paid from asa.entries e join asa.categories c on c.id = e.category_id where c.tournament_id = p_tournament;
end $$;

revoke all on function asa._person_key(text, date), asa._clash(uuid, text, timestamptz), asa._no_clash(), asa._sync_arrivals(uuid),
  asa.schedule_match(uuid, text, timestamptz, int), asa.entry_people(uuid), asa.check_in_person(uuid, text, boolean), asa.check_in(uuid, boolean),
  asa.set_tournament_extras(uuid, jsonb), asa.record_payment(uuid, text, int), asa.tournament_extras(uuid), asa.entry_payments(uuid) from public, anon, authenticated;
grant execute on function asa.schedule_match(uuid, text, timestamptz, int), asa.entry_people(uuid), asa.check_in_person(uuid, text, boolean),
  asa.check_in(uuid, boolean), asa.set_tournament_extras(uuid, jsonb), asa.record_payment(uuid, text, int), asa.tournament_extras(uuid),
  asa.entry_payments(uuid) to authenticated, service_role;
grant execute on function asa._person_key(text, date) to authenticated, service_role;
