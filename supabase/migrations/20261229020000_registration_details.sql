-- Registration details from the ASA Google Forms: each player's address, Facebook account and photo; each entry's
-- reference names, proof of payment and a payment note. Photos and proofs are private (bucket id-photos) and are
-- deleted with the ID photos after the event. Safe to run more than once.

alter table asa.players add column if not exists address text not null default '' check (length(address) <= 300);
alter table asa.players add column if not exists facebook text not null default '' check (length(facebook) <= 200);
alter table asa.players add column if not exists photo_path text;                 -- photo of the player, for level validation
alter table asa.entries add column if not exists reference_names text not null default '' check (length(reference_names) <= 500);
alter table asa.entries add column if not exists payment_proof_path text;
alter table asa.entries add column if not exists payment_note text not null default '' check (length(payment_note) <= 300);

-- proofs of payment may be PDFs
update storage.buckets set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'] where id = 'id-photos';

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
  r.address := coalesce(p ->> 'address', ''); r.facebook := coalesce(p ->> 'facebook', '');
  r.id_photo_path := nullif(p ->> 'id_photo_path', ''); r.photo_path := nullif(p ->> 'photo_path', '');
  r.id_check := p -> 'id_check'; r.photo_delete_after := nullif(p ->> 'photo_delete_after', '')::date;
  return r;
end $$;

-- the old three-argument versions are replaced by ones that also take the entry's details
drop function if exists asa.register_entry(uuid, jsonb, jsonb);
drop function if exists asa.add_entry(uuid, jsonb, jsonb);
drop function if exists asa._register(uuid, jsonb, jsonb, boolean);

-- shared by the public form and by organizers adding someone by hand.
-- A full category puts the entry on the waiting list. The category row is locked, so two people cannot take the last place at once.
-- p_entry: {reference_names, payment_proof_path, payment_note}, all optional.
create or replace function asa._register(p_category uuid, p_player1 jsonb, p_player2 jsonb, p_public boolean, p_entry jsonb default null)
returns table (entry_id uuid, entry_status text)
language plpgsql security definer set search_path = '' as $$
declare c asa.categories; t asa.tournaments; r1 asa.players; r2 asa.players; why text; held int; st text; id1 uuid; id2 uuid; eid uuid;
        x jsonb := coalesce(p_entry, '{}');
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
  insert into asa.players (full_name, birth_date, gender, email, phone, club, address, facebook, id_photo_path, photo_path, id_check, photo_delete_after)
  values (r1.full_name, r1.birth_date, r1.gender, r1.email, r1.phone, r1.club, r1.address, r1.facebook, r1.id_photo_path, r1.photo_path, r1.id_check, r1.photo_delete_after)
  returning id into id1;
  if r2.full_name is not null then
    insert into asa.players (full_name, birth_date, gender, email, phone, club, address, facebook, id_photo_path, photo_path, id_check, photo_delete_after)
    values (r2.full_name, r2.birth_date, r2.gender, r2.email, r2.phone, r2.club, r2.address, r2.facebook, r2.id_photo_path, r2.photo_path, r2.id_check, r2.photo_delete_after)
    returning id into id2;
  end if;
  select count(*) into held from asa.entries where category_id = p_category and status in ('pending', 'approved');
  st := case when held >= c.capacity then 'waitlisted' else 'pending' end;
  insert into asa.entries (category_id, player1_id, player2_id, label, status, reference_names, payment_proof_path, payment_note)
  values (p_category, id1, id2, r1.full_name || coalesce(' / ' || r2.full_name, ''), st,
          btrim(coalesce(x ->> 'reference_names', '')), nullif(x ->> 'payment_proof_path', ''), btrim(coalesce(x ->> 'payment_note', '')))
  returning id into eid;
  perform asa._log(t.id, null, 'registered', null, jsonb_build_object('entry', eid, 'category', p_category, 'status', st), '');
  return query select eid, st;
end $$;

-- the public registration form. Only the website's server calls this (with the service key), after its anti-bot check.
create or replace function asa.register_entry(p_category uuid, p_player1 jsonb, p_player2 jsonb default null, p_entry jsonb default null)
returns table (entry_id uuid, entry_status text)
language sql security definer set search_path = '' as $$
  select * from asa._register(p_category, p_player1, p_player2, true, p_entry);
$$;

-- an organizer adds a registration by hand (any time before the draw)
create or replace function asa.add_entry(p_category uuid, p_player1 jsonb, p_player2 jsonb default null, p_entry jsonb default null)
returns table (entry_id uuid, entry_status text)
language plpgsql security definer set search_path = '' as $$
begin
  perform asa._need_manager((select tournament_id from asa.categories where id = p_category));
  return query select * from asa._register(p_category, p_player1, p_player2, false, p_entry);
end $$;

-- the entry list for organizers now includes the entry's own details
drop function if exists asa.list_entries(uuid);
create or replace function asa.list_entries(p_category uuid)
returns table (id uuid, label text, status text, reason text, seed int, payment_status text, created_at timestamptz, version int,
               reference_names text, payment_note text, has_payment_proof boolean, players jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform asa._need_manager((select tournament_id from asa.categories where categories.id = p_category));
  return query
    select e.id, e.label, e.status, e.reason, e.seed, e.payment_status, e.created_at, e.version,
           e.reference_names, e.payment_note, e.payment_proof_path is not null,
           jsonb_agg(to_jsonb(p) - 'created_at' order by p.id = e.player2_id)
    from asa.entries e join asa.players p on p.id in (e.player1_id, e.player2_id)
    where e.category_id = p_category
    group by e.id order by e.status = 'waitlisted', e.created_at;
end $$;

-- every private file whose keep-until date has passed: ID photos, player photos and proofs of payment
create or replace function asa.photos_to_delete() returns table (player_id uuid, path text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.id_photo_path from asa.players p where p.id_photo_path is not null and p.photo_delete_after < current_date
  union all
  select p.id, p.photo_path from asa.players p where p.photo_path is not null and p.photo_delete_after < current_date
  union all
  select p.id, e.payment_proof_path from asa.entries e join asa.players p on p.id = e.player1_id
  where e.payment_proof_path is not null and p.photo_delete_after < current_date;
$$;
create or replace function asa.forget_photos(p_players uuid[]) returns void
language sql security definer set search_path = '' as $$
  update asa.players set id_photo_path = null, photo_path = null where id = any (p_players);
  update asa.entries set payment_proof_path = null where player1_id = any (p_players);
$$;

revoke all on function asa._register(uuid, jsonb, jsonb, boolean, jsonb), asa.register_entry(uuid, jsonb, jsonb, jsonb),
  asa.add_entry(uuid, jsonb, jsonb, jsonb), asa.list_entries(uuid) from public, anon, authenticated;
grant execute on function asa.add_entry(uuid, jsonb, jsonb, jsonb), asa.list_entries(uuid) to authenticated;
grant execute on function asa._register(uuid, jsonb, jsonb, boolean, jsonb), asa.register_entry(uuid, jsonb, jsonb, jsonb),
  asa.add_entry(uuid, jsonb, jsonb, jsonb), asa.list_entries(uuid) to service_role;

-- an organizer marks an entry paid, unpaid or waived (after checking the proof of payment)
create or replace function asa.set_payment(p_entry uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare t uuid;
begin
  select c.tournament_id into t from asa.entries e join asa.categories c on c.id = e.category_id where e.id = p_entry;
  if t is null then raise exception 'That registration was not found.'; end if;
  perform asa._need_manager(t);
  if p_status not in ('unpaid', 'paid', 'waived') then raise exception 'Choose paid, unpaid or waived.'; end if;
  update asa.entries set payment_status = p_status where id = p_entry;
  perform asa._log(t, null, 'payment', null, jsonb_build_object('entry', p_entry, 'payment', p_status), '');
end $$;
revoke all on function asa.set_payment(uuid, text) from public, anon, authenticated;
grant execute on function asa.set_payment(uuid, text) to authenticated, service_role;
