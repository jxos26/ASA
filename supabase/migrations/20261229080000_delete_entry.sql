-- The administrator deletes a registration completely (for test entries): the entry, its petitions, its players when no other
-- entry uses them, and returns the private file paths so the website removes the files. Refused once the entry is in a draw;
-- real players are withdrawn or rejected instead, which keeps the record.
create or replace function asa.delete_entry(p_entry uuid) returns text[]
language plpgsql security definer set search_path = '' as $$
declare e asa.entries; t uuid; files text[];
begin
  if not public.is_staff(array['admin']) then raise exception 'Only the administrator can delete registrations.' using errcode = 'PT403'; end if;
  select * into e from asa.entries where id = p_entry for update;
  if not found then raise exception 'That registration was not found.'; end if;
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
revoke all on function asa.delete_entry(uuid) from public, anon, authenticated;
grant execute on function asa.delete_entry(uuid) to authenticated, service_role;
