-- Limits against floods that the captcha alone does not stop.
-- 1. Public registration: at most 8 registrations a day with the same email address (a parent registering several children
--    fits easily). Refused registrations leave nothing behind: the website removes their uploaded files.
-- 2. Petitions: one open petition per registration from the same contact, and at most 10 open petitions per registration.

create or replace function asa.register_entry(p_category uuid, p_player1 jsonb, p_player2 jsonb default null, p_entry jsonb default null)
returns table (entry_id uuid, entry_status text)
language plpgsql security definer set search_path = '' as $$
declare mail text := lower(btrim(coalesce(p_player1 ->> 'email', '')));
begin
  if mail <> '' and (select count(*) from asa.entries e join asa.players p on p.id = e.player1_id
                     where lower(p.email) = mail and e.created_at > now() - interval '1 day') >= 8 then
    raise exception 'Too many registrations with this email address today. Contact the organizers if you need more.' using errcode = 'PT429';
  end if;
  return query select * from asa._register(p_category, p_player1, p_player2, true, p_entry);
end $$;

create or replace function asa.file_petition(p_entry uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare t asa.tournaments; e asa.entries; id uuid; who text := lower(btrim(coalesce(p ->> 'contact', '')));
begin
  select * into e from asa.entries where entries.id = p_entry;
  if not found or e.status not in ('pending', 'approved', 'waitlisted') then raise exception 'That registration was not found.'; end if;
  select tt.* into t from asa.tournaments tt join asa.categories c on c.tournament_id = tt.id where c.id = e.category_id;
  if not t.is_public or t.status in ('draft', 'completed', 'cancelled') then raise exception 'Petitions are not open for this tournament.'; end if;
  if t.petition_closes_at is not null and now() >= t.petition_closes_at then raise exception 'The petition deadline has passed.'; end if;
  if length(btrim(coalesce(p ->> 'reason', ''))) < 10 then raise exception 'Explain the reason for the petition (at least a sentence).'; end if;
  if who <> '' and exists (select 1 from asa.petitions pt where pt.entry_id = p_entry and pt.status = 'open' and lower(btrim(pt.petitioner_contact)) = who) then
    raise exception 'You already have an open petition about this registration. The organizers will review it.' using errcode = 'PT429';
  end if;
  if (select count(*) from asa.petitions pt where pt.entry_id = p_entry and pt.status = 'open') >= 10 then
    raise exception 'This registration already has many open petitions. The organizers are reviewing them.' using errcode = 'PT429';
  end if;
  insert into asa.petitions (tournament_id, entry_id, petitioner_name, petitioner_contact, reason, photo_path)
  values (t.id, p_entry, btrim(coalesce(p ->> 'name', '')), btrim(coalesce(p ->> 'contact', '')), btrim(p ->> 'reason'), nullif(p ->> 'photo_path', ''))
  returning petitions.id into id;
  perform asa._log(t.id, null, 'petition_filed', null, jsonb_build_object('petition', id, 'entry', p_entry), '');
  return id;
end $$;

revoke all on function asa.register_entry(uuid, jsonb, jsonb, jsonb), asa.file_petition(uuid, jsonb) from public, anon, authenticated;
grant execute on function asa.register_entry(uuid, jsonb, jsonb, jsonb), asa.file_petition(uuid, jsonb) to service_role;
