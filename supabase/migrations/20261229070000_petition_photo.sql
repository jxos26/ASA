-- A petition may carry one picture (proof, e.g. a screenshot of results at a higher level). Private (bucket id-photos),
-- seen only by the tournament's organizers, deleted by the daily clean-up with the other files after the event.
alter table asa.petitions add column if not exists photo_path text;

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
  insert into asa.petitions (tournament_id, entry_id, petitioner_name, petitioner_contact, reason, photo_path)
  values (t.id, p_entry, btrim(coalesce(p ->> 'name', '')), btrim(coalesce(p ->> 'contact', '')), btrim(p ->> 'reason'), nullif(p ->> 'photo_path', ''))
  returning petitions.id into id;
  perform asa._log(t.id, null, 'petition_filed', null, jsonb_build_object('petition', id, 'entry', p_entry), '');
  return id;
end $$;

drop function if exists asa.list_petitions(uuid);
create or replace function asa.list_petitions(p_tournament uuid)
returns table (id uuid, entry_id uuid, entry_label text, category_name text, petitioner_name text, petitioner_contact text, reason text,
               status text, decision_note text, created_at timestamptz, has_photo boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform asa._need_manager(p_tournament);
  return query
    select pt.id, pt.entry_id, e.label, c.name, pt.petitioner_name, pt.petitioner_contact, pt.reason, pt.status, pt.decision_note, pt.created_at,
           pt.photo_path is not null
    from asa.petitions pt join asa.entries e on e.id = pt.entry_id join asa.categories c on c.id = e.category_id
    where pt.tournament_id = p_tournament
    order by pt.status <> 'open', pt.created_at;
end $$;
revoke all on function asa.list_petitions(uuid) from public, anon, authenticated;
grant execute on function asa.list_petitions(uuid) to authenticated, service_role;

-- the clean-up list now includes petition pictures (player_id null: the cron forgets those by path)
create or replace function asa.photos_to_delete() returns table (player_id uuid, path text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.id_photo_path from asa.players p where p.id_photo_path is not null and p.photo_delete_after < current_date
  union all
  select p.id, p.photo_path from asa.players p where p.photo_path is not null and p.photo_delete_after < current_date
  union all
  select p.id, e.payment_proof_path from asa.entries e join asa.players p on p.id = e.player1_id
  where e.payment_proof_path is not null and p.photo_delete_after < current_date
  union all
  select null::uuid, pt.photo_path from asa.petitions pt join asa.tournaments t on t.id = pt.tournament_id
  where pt.photo_path is not null and coalesce(t.ends_on, t.starts_on, pt.created_at::date) + t.photo_keep_days < current_date;
$$;
