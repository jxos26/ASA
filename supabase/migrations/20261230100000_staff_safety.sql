-- Staff dashboard safety (audit R1, R3, private details).
-- 1. Draw lock: a draw can only be made once registration is closed (the tournament's stage: organizers may close it
--    before the deadline), the petition deadline has passed and the category has its minimum
--    entries. Checked when a category's draw leaves "none" (asa.generate_draw), so every way of making a draw is covered.
--    To go ahead with fewer entries, the committee lowers the category's minimum first (kept in the history).
-- 2. Delete: only a withdrawn or rejected registration can be deleted (test entries). Real players stay as withdrawn or rejected.
-- 3. Opening a registration's private details (birth dates, phone, address) is recorded in the history.

create or replace function asa._draw_lock() returns trigger
language plpgsql security definer set search_path = '' as $$
declare t asa.tournaments; n int;
begin
  select * into t from asa.tournaments where id = new.tournament_id;
  if t.status = 'registration_open' then
    raise exception 'Registration is still open. Close it before making draws.' using errcode = 'PT409';
  end if;
  if t.petition_closes_at is not null and now() < t.petition_closes_at then
    raise exception 'Petitions close % (Manila time). Make draws after that.', to_char(t.petition_closes_at at time zone 'Asia/Manila', 'Mon DD, HH12:MI AM') using errcode = 'PT409';
  end if;
  select count(*) into n from asa.entries where category_id = new.id and status = 'approved';
  if new.min_entries is not null and n < new.min_entries then
    raise exception '% has % approved entries; it needs at least %. If the committee allows it, lower the minimum in the category settings first.', new.name, n, new.min_entries using errcode = 'PT409';
  end if;
  return new;
end $$;

drop trigger if exists draw_lock on asa.categories;
create trigger draw_lock before update of draw_status on asa.categories
  for each row when (old.draw_status = 'none' and new.draw_status <> 'none') execute function asa._draw_lock();

create or replace function asa.delete_entry(p_entry uuid) returns text[]
language plpgsql security definer set search_path = '' as $$
declare e asa.entries; t uuid; files text[];
begin
  if not public.is_staff(array['admin']) then raise exception 'Only the administrator can delete registrations.' using errcode = 'PT403'; end if;
  select * into e from asa.entries where id = p_entry for update;
  if not found then raise exception 'That registration was not found.'; end if;
  if e.status not in ('withdrawn', 'rejected') then
    raise exception 'Withdraw or reject this registration first. Deleting is only for test entries.';
  end if;
  if exists (select 1 from asa.matches m where p_entry in (m.entry1_id, m.entry2_id)) then
    raise exception 'This registration is in the draw. Withdraw it instead.';
  end if;
  t := asa._tournament_of(e.category_id);
  select array_remove(array[e.payment_proof_path] || array_agg(pt.photo_path), null) into files
    from asa.petitions pt where pt.entry_id = p_entry;
  delete from asa.entries where id = p_entry;                              -- petitions go with it (on delete cascade)
  select files || coalesce(array_agg(x), '{}') into files
    from asa.players p, unnest(array[p.photo_path, p.id_photo_path]) x
    where p.id in (e.player1_id, e.player2_id) and x is not null
      and not exists (select 1 from asa.entries o where p.id in (o.player1_id, o.player2_id));
  delete from asa.players p where p.id in (e.player1_id, e.player2_id)
    and not exists (select 1 from asa.entries o where p.id in (o.player1_id, o.player2_id));
  perform asa._log(t, null, 'entry_deleted', jsonb_build_object('entry', p_entry, 'label', e.label), null, '');
  return coalesce(files, '{}');
end $$;

create or replace function asa.log_private_view(p_entry uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare e asa.entries; t uuid;
begin
  select * into e from asa.entries where id = p_entry;
  if not found then raise exception 'That registration was not found.'; end if;
  t := asa._tournament_of(e.category_id);
  perform asa._need_manager(t);
  perform asa._log(t, null, 'private_details_viewed', null, jsonb_build_object('entry', p_entry, 'label', e.label), '');
end $$;

revoke all on function asa._draw_lock(), asa.delete_entry(uuid), asa.log_private_view(uuid) from public, anon, authenticated;
grant execute on function asa.delete_entry(uuid), asa.log_private_view(uuid) to authenticated, service_role;
