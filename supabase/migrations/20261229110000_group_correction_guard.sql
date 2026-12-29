-- Correcting a group result after the knockout was made from the group standings: the knockout does not change by itself,
-- so the organizer must confirm (p_cascade) and fix the knockout with "swap entries" if a different team should be through.
-- Otherwise the same as before (20261224000000_asa.sql).
create or replace function asa._set_result(p_match uuid, p_games jsonb, p_outcome text, p_winner int, p_reason text, p_cascade boolean, p_action text)
returns int language plpgsql security definer set search_path = '' as $$
declare mm asa.matches; nx asa.matches; v int;
begin
  mm := asa._match(p_match);
  if mm.kind = 'group' and mm.status = 'finished' and p_cascade is not true
     and exists (select 1 from asa.matches k where k.category_id = mm.category_id and k.kind = 'knockout' and k.archived_at is null) then
    raise exception 'The knockout was already made from the group standings, and it will not change by itself. Confirm to save, then swap entries in the knockout if a different team should be through.'
      using errcode = 'PT409', hint = 'needs_cascade';
  end if;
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
revoke all on function asa._set_result(uuid, jsonb, text, int, text, boolean, text) from public, anon, authenticated;
