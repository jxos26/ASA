// Database tests for the new tournament system (supabase-step35.sql), on an in-memory Postgres (PGlite).
// Runs every SQL step twice (they must be safe to re-run), then plays a whole tournament as different people:
// admin, two organizers, two umpires, a pending account, the public (anon) and the website's server (service role).
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { matchState } from '../src/lib/scoring.ts';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const db = new PGlite();
let fails = 0, passes = 0;
const ok = (c, name, extra) => { if (c) passes++; else { fails++; console.log('  FAIL ' + name + (extra === undefined ? '' : '  -> ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)))); } };
const section = s => console.log('-- ' + s);

// ---- the parts of Supabase the SQL relies on
await db.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
grant usage on schema auth to anon, authenticated, service_role; grant execute on all functions in schema auth to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
create schema storage; grant usage on schema storage to anon, authenticated, service_role;
create table storage.buckets (id text primary key, name text, public bool, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text, metadata jsonb);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name, '/') $$;
create publication supabase_realtime;
`);
const U = n => '00000000-0000-0000-0000-' + String(n).padStart(12, '0');
const ADMIN = U(1), ORG = U(2), ORG2 = U(3), UMP = U(4), UMP2 = U(5), PEND = U(6);
await db.exec(`insert into auth.users (id, email) values ${[ADMIN, ORG, ORG2, UMP, UMP2, PEND].map((u, i) => `('${u}', 'u${i}@test.local')`).join(', ')}`);

section('the database setup (supabase/migrations), each file run twice');
const migrations = path.join(root, 'supabase', 'migrations');
const steps = fs.readdirSync(migrations).filter(f => f.endsWith('.sql')).sort();
for (const f of steps) {
  const sql = fs.readFileSync(path.join(migrations, f), 'utf8');
  try { await db.exec(sql); await db.exec(sql); ok(true); } catch (e) { ok(false, f, e.message); }
}
ok(steps.length > 0, 'the database setup exists');
await db.exec(`insert into public.staff (user_id, email, role, status) values
  ('${ADMIN}', 'a', 'admin', 'approved'), ('${ORG}', 'o', 'organizer', 'approved'), ('${ORG2}', 'o2', 'organizer', 'approved'),
  ('${UMP}', 'u', 'umpire', 'approved'), ('${UMP2}', 'u2', 'umpire', 'approved'), ('${PEND}', 'p', 'umpire', 'pending')
  on conflict (user_id) do update set role = excluded.role, status = excluded.status`);

// ---- run SQL as someone: a user id, null (the public) or 'service' (the website's server)
const as = async (who, sql, params) => {
  const role = who === 'service' ? 'service_role' : who ? 'authenticated' : 'anon';
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${who && who !== 'service' ? who : ''}', false); set role ${role};`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role'); }
};
const arg = a => (a !== null && typeof a === 'object' ? JSON.stringify(a) : a);
const call = async (who, fn, ...args) => (await as(who, `select ${fn}(${args.map((_, i) => '$' + (i + 1)).join(', ')}) as r`, args.map(arg)))[0].r;
const rows = (who, fn, ...args) => as(who, `select * from ${fn}(${args.map((_, i) => '$' + (i + 1)).join(', ')})`, args.map(arg));
const err = async f => { try { await f(); return null; } catch (e) { return e; } };
const refused = async (f, re, name) => { const e = await err(f); ok(e && (re instanceof RegExp ? re.test(e.message) : e.code === re), name, e ? e.code + ' ' + e.message : 'it was allowed'); return e; };
const sys = async (sql, p) => (await db.query(sql, p)).rows;                         // database owner: for looking, never for changes
const match = async id => (await sys('select * from asa.matches where id = $1', [id]))[0];
const pl = (full_name, gender = 'male', birth_date = '1995-05-05') => ({ full_name, gender, birth_date });

section('scoring: the database and lib/scoring.ts agree on every shared case');
const cases = JSON.parse(fs.readFileSync(path.join(root, 'tests', 'scoring-cases.json'), 'utf8'));
for (const c of cases) {
  const rules = c.rules || { bestOf: 3, points: 21, cap: 30 };
  const s = (await sys('select asa.match_state($1::jsonb, $2::jsonb) s', [JSON.stringify(c.g), JSON.stringify(rules)]))[0].s, t = matchState(c.g, rules);
  ok(s.ok === c.ok && (!c.ok || s.winner === c.winner), 'sql ' + JSON.stringify(c.g), s);
  ok(s.ok === t.ok && (s.ok ? s.winner === t.winner && s.complete === t.complete : s.error === t.error), 'sql = ts ' + JSON.stringify(c.g), [s, t]);
}

section('tournaments: who can create, see and change');
await refused(async () => call(PEND, 'asa.create_tournament', { name: 'X' }), 'PT403', 'a pending account cannot create a tournament');
await refused(async () => call(null, 'asa.create_tournament', { name: 'X' }), /permission denied/, 'the public cannot create a tournament');
await refused(async () => call(ORG, 'asa.create_tournament', { name: 'X', rules: { bestOf: 1, points: 31, cap: 31 } }), 'PT403', 'an organizer cannot set scoring rules');
const T = await call(ORG, 'asa.create_tournament', { name: 'ASA Open 2027', venue: 'ASA Gym', starts_on: '2027-03-01', ends_on: '2027-03-02', reg_closes_at: '2027-02-20T00:00:00Z' });
ok(T, 'an organizer creates a tournament');
ok((await as(null, 'select id from asa.tournaments')).length === 0, 'the public cannot see a draft');
ok((await as(ORG2, 'select id from asa.tournaments')).length === 0, 'another organizer cannot see it');
ok((await as(ADMIN, 'select id from asa.tournaments')).length === 1, 'the administrator can see it');
const tv = async () => (await sys('select version from asa.tournaments where id = $1', [T]))[0].version;
await refused(async () => call(ORG2, 'asa.update_tournament', T, { name: 'Hijacked' }, 0), 'PT403', 'another organizer cannot change it');
await refused(async () => call(ORG, 'asa.update_tournament', T, { name: 'Renamed' }, 99), 'PT409', 'a change based on an old copy is refused');
await refused(async () => call(ORG, 'asa.set_tournament_status', T, 'completed', await tv(), ''), /cannot become completed/, 'draft cannot jump to completed');
await refused(async () => call(ORG, 'asa.create_tournament', { name: 'Bad dates', starts_on: '2027-03-02', ends_on: '2027-03-01' }), /check constraint/, 'end date before start date is refused');
await call(ORG, 'asa.update_tournament', T, { is_public: true, description: 'Our open' }, await tv());
await call(ORG, 'asa.set_tournament_status', T, 'registration_open', await tv(), '');
ok((await as(null, 'select status from asa.tournaments'))[0]?.status === 'registration_open', 'the public sees it once registration opens');

section('categories');
const cat = p => call(ORG, 'asa.save_category', T, null, p, null);
const MD = await cat({ name: "Men's Doubles 18+", discipline: 'doubles', gender: 'men', level: 'intermediate', min_age: 18, capacity: 5 });
const WS = await cat({ name: "Women's Singles", discipline: 'singles', gender: 'women', format: 'round_robin', capacity: 8 });
const XD = await cat({ name: 'Mixed Doubles', discipline: 'doubles', gender: 'mixed', capacity: 8 });
ok(MD && WS && XD, 'organizer creates three categories');
await refused(async () => cat({ name: 'Mixed Singles', discipline: 'singles', gender: 'mixed' }), /check constraint/, 'mixed singles is not a category');
await refused(async () => call(ORG2, 'asa.save_category', T, null, { name: 'Sneaky', discipline: 'singles' }, null), 'PT403', 'another organizer cannot add a category');

section('registration: eligibility, duplicates, capacity and the waiting list');
const reg = (c, a, b = null) => rows('service', 'asa.register_entry', c, a, b);
await refused(async () => rows(null, 'asa.register_entry', MD, pl('Anon A'), pl('Anon B')), /permission denied/, 'the public cannot call registration directly (it goes through the website server and its anti-bot check)');
await refused(async () => rows(ORG, 'asa.register_entry', MD, pl('Org A'), pl('Org B')), /permission denied/, 'a signed-in account cannot call the public registration directly');
await refused(async () => reg(MD, pl('Ana Cruz', 'female'), pl('Ben Lim')), /men only/, "a woman cannot enter men's doubles");
await refused(async () => reg(MD, pl('Kid One', 'male', '2012-01-01'), pl('Ben Lim')), /ages 18 and up/, 'an under-18 player is refused');
const U9 = await cat({ name: 'U9 Boys Singles', discipline: 'singles', gender: 'men', max_age: 9, capacity: 4 });
await refused(async () => reg(U9, pl('Late Seventeen', 'male', '2017-12-31')), /under \(born 2018 or later\)/, 'ages go by birth year: born 2017 is out of U9 even though still 9 on the first day');
ok((await reg(U9, pl('Early Eighteen', 'male', '2018-01-01')))[0]?.entry_status === 'pending', 'born 2018 enters U9 (turns 9 in 2027)');
await refused(async () => reg(MD, pl('Solo Sam')), /add a partner/, 'doubles needs a partner');
await refused(async () => reg(MD, pl('No Birthday', 'male', ''), pl('Ben Lim')), /date of birth/, 'an age limit needs a date of birth');
await refused(async () => reg(XD, pl('Al Reyes'), pl('Bo Tan')), /one man and one woman/, 'mixed needs one man and one woman');
await refused(async () => reg(WS, pl('Cy Uy', 'female'), pl('Di Go', 'female')), /singles category/, 'singles takes one player');
const md = [];
for (let i = 1; i <= 6; i++) md.push((await reg(MD, pl('Man ' + i + 'A'), pl('Man ' + i + 'B')))[0]);
ok(md.slice(0, 5).every(r => r.entry_status === 'pending') && md[5].entry_status === 'waitlisted', 'five places: the sixth pair goes on the waiting list', md.map(r => r.entry_status));
await refused(async () => reg(MD, pl('Man 1A'), pl('Someone New')), /already registered/, 'the same player cannot register twice in a category');
ok((await reg(XD, pl('Al Reyes'), pl('Cora Diaz', 'female')))[0].entry_status === 'pending', 'a mixed pair registers');
const ws = [];
for (const n of ['Ivy', 'Joy', 'Kay', 'Liz']) ws.push((await reg(WS, pl(n + ' Santos', 'female')))[0].entry_id);
ok(ws.length === 4, "four women register for the women's singles");
{ const FL = await cat({ name: 'Flood test', discipline: 'singles', capacity: 32 });
  for (let i = 1; i <= 8; i++) await reg(FL, { ...pl('Flood ' + i), email: 'Flood@Test.local' });
  await refused(async () => reg(FL, { ...pl('Flood 9'), email: 'flood@test.local' }), /Too many registrations/, 'at most 8 registrations a day with one email address');
  ok((await reg(FL, { ...pl('Other Mail'), email: 'other@test.local' }))[0]?.entry_status === 'pending', 'other addresses still register');
  await sys('update asa.entries set created_at = created_at - interval \'2 days\' where category_id = $1', [FL]);
  ok((await reg(FL, { ...pl('Next Day'), email: 'flood@test.local' }))[0]?.entry_status === 'pending', 'the next day the same address can register again'); }

section('privacy: the public sees approved names only');
ok((await as(null, 'select id from asa.entries')).length === 0, 'the public sees no entries before approval');
await refused(async () => as(null, 'select payment_status from asa.entries'), /permission denied/, 'the public cannot read payment status');
await refused(async () => as(null, 'select * from asa.players'), /permission denied/, 'the public cannot read player details');
await refused(async () => as(UMP, 'select * from asa.players'), /permission denied/, 'staff cannot read player details directly either');
ok((await rows(ORG, 'asa.list_entries', MD)).length === 6, 'the organizer lists registrations with contact details');
await refused(async () => rows(ORG2, 'asa.list_entries', MD), 'PT403', 'another organizer cannot list them');

section('approving, rejecting and the waiting list moving up');
const ev = async id => (await sys('select version from asa.entries where id = $1', [id]))[0].version;
const decide = async (who, id, st, why = '') => call(who, 'asa.decide_entry', id, st, await ev(id), why);
await refused(async () => decide(ORG, md[0].entry_id, 'rejected'), /reason/, 'rejecting needs a reason');
await decide(ORG, md[0].entry_id, 'rejected', 'Duplicate of another pair');
ok((await sys('select status from asa.entries where id = $1', [md[5].entry_id]))[0].status === 'pending', 'the first on the waiting list moves up when a place frees');
await refused(async () => decide(ORG, md[0].entry_id, 'approved'), /full/, 'a rejected pair cannot be approved into a full category');
for (const r of md.slice(1)) await decide(ORG, r.entry_id, 'approved');
for (const id of ws) await decide(ORG, id, 'approved');
ok((await as(null, 'select id from asa.entries where category_id = $1', [MD])).length === 5, 'the public now sees the five approved pairs');

section('seeds are unique');
{ const C = await cat({ name: 'Seeds', discipline: 'singles' });
  const a = (await rows(ORG, 'asa.add_entry', C, pl('Seed A')))[0].entry_id, b = (await rows(ORG, 'asa.add_entry', C, pl('Seed B')))[0].entry_id;
  await call(ORG, 'asa.set_seed', a, 1, await ev(a));
  await refused(async () => call(ORG, 'asa.set_seed', b, 1, await ev(b)), /already given/, 'two entries cannot share a seed, even before approval');
  await refused(async () => call(ORG, 'asa.set_seed', b, 2, 99), 'PT409', 'setting a seed checks the version'); }
section('draws are locked until registration and petitions close (audit R1)');
await refused(async () => call(ORG, 'asa.generate_draw', MD), /Registration is still open/, 'no draw while registration is open');
await call(ORG, 'asa.set_tournament_status', T, 'registration_closed', await tv(), '');
await call(ORG, 'asa.update_tournament', T, { petition_closes_at: '2999-01-01T00:00:00Z' }, await tv());
await refused(async () => call(ORG, 'asa.generate_draw', MD), /Petitions close/, 'no draw before the petition deadline');
await call(ORG, 'asa.update_tournament', T, { petition_closes_at: null }, await tv());

section('knockout draws of every size: n-1 matches, byes to the top seeds, everyone placed once');
for (const n of [2, 3, 5, 7, 8, 9]) {
  const C = await cat({ name: 'Size ' + n, discipline: 'singles', capacity: 16 });
  const ids = [];
  for (let i = 1; i <= n; i++) ids.push((await rows(ORG, 'asa.add_entry', C, pl('P' + n + '-' + i)))[0].entry_id);
  for (const id of ids) await decide(ORG, id, 'approved');
  for (let i = 0; i < n; i++) await call(ORG, 'asa.set_seed', ids[i], i + 1, await ev(ids[i]));
  const count = await call(ORG, 'asa.generate_draw', C);
  const ms = await sys('select * from asa.matches where category_id = $1', [C]);
  let size = 1; while (size < n) size *= 2;
  const byes = size - n, r1 = ms.filter(m => m.round === 1), placed = r1.flatMap(m => [m.entry1_id, m.entry2_id]);
  const byeTeams = ms.filter(m => m.round === 2).flatMap(m => [m.entry1_id, m.entry2_id]).filter(Boolean);
  const all = placed.concat(n > 2 ? byeTeams : []);
  ok(count === n - 1 && ms.length === n - 1, `${n} entries: ${n - 1} matches`, count);
  ok(r1.length === (n - byes) / 2 || n === 2, `${n} entries: ${(n - byes) / 2} first-round matches`, r1.length);
  ok(new Set(all).size === n && all.length === n, `${n} entries: everyone placed exactly once`, all.length);
  ok(ids.slice(0, byes).every(id => byeTeams.includes(id)), `${n} entries: seeds 1-${byes} get the byes`);
  ok(r1.every(m => m.status === 'ready') && ms.filter(m => m.next_match_id === null).length === 1, `${n} entries: one final, first round ready`);
}

section('the men\'s doubles draw: draft, swap, publish');
await refused(async () => call(ORG2, 'asa.generate_draw', MD), 'PT403', 'another organizer cannot make the draw');
ok(await call(ORG, 'asa.generate_draw', MD) === 4, '5 pairs: 4 matches');
ok((await as(null, 'select id from asa.matches where category_id = $1', [MD])).length === 0, 'the public cannot see a draft draw');
const r1m = (await sys(`select * from asa.matches where category_id = $1 and round = 1`, [MD]))[0];
const someBye = (await sys(`select entry1_id from asa.matches where category_id = $1 and round = 2 and entry1_id is not null limit 1`, [MD]))[0].entry1_id;
await call(ORG, 'asa.swap_entries', MD, r1m.entry1_id, someBye);
ok((await match(r1m.id)).entry1_id === someBye, 'organizer swaps two entries in the draft');
await refused(async () => rows(ORG, 'asa.assign_umpire', r1m.id, UMP, 0), /Publish the draw first/, 'umpires are assigned after publishing');
await call(ORG, 'asa.clear_draft_draw', MD);
ok((await sys('select count(*)::int n from asa.matches where category_id = $1', [MD]))[0].n === 0, 'a draft draw can be cleared');
await call(ORG, 'asa.generate_draw', MD);
await call(ORG, 'asa.publish_draw', MD);
ok((await as(null, 'select id from asa.matches where category_id = $1', [MD])).length === 4, 'the public sees the published draw');
await refused(async () => call(ORG, 'asa.clear_draft_draw', MD), /published draw keeps/, 'a published draw cannot be cleared');
await refused(async () => decide(ORG, md[1].entry_id, 'pending'), /draw is already made/, 'entries are locked once the draw is made');

section('umpire scoring: only the assigned umpire, real scores only, no overwriting');
const M1 = (await sys(`select id from asa.matches where category_id = $1 and round = 1`, [MD]))[0].id;
const mv = async id => (await match(id)).version;
await refused(async () => call(UMP, 'asa.save_score', M1, [[1, 0]], await mv(M1), false), 'PT403', 'an umpire cannot score a match that is not theirs');
await refused(async () => call(ORG, 'asa.assign_umpire', M1, PEND, await mv(M1)), /not approved/, 'a pending account cannot be made umpire');
await call(ORG, 'asa.assign_umpire', M1, UMP, await mv(M1));
ok((await rows(UMP, 'asa.my_matches')).length === 1, 'the umpire sees their one assigned match');
ok((await rows(UMP2, 'asa.my_matches')).length === 0, 'another umpire sees none');
const v1 = await mv(M1);
const serve = { games: [{ first: 1, right: [0, 0], rallies: '11111222' }] };
await refused(async () => call(UMP, 'asa.save_score', M1, [[5, 3]], v1, false, '[1,2]'), /serve record/, 'a serve record must be an object');
const v2 = await call(UMP, 'asa.save_score', M1, [[5, 3]], v1, false, serve);
ok(v2 === v1 + 1 && (await match(M1)).status === 'in_progress', 'umpire saves a live score; the match is in progress');
ok(JSON.stringify((await match(M1)).serve) === JSON.stringify(serve), 'the serve record (who serves) is saved with the score');
ok(JSON.stringify((await rows(UMP, 'asa.my_matches')).find(r => r.match_id === M1)?.serve) === JSON.stringify(serve), 'and the umpire gets it back after a reload');
await refused(async () => call(UMP, 'asa.save_score', M1, [[6, 3]], v1, false), 'PT409', 'a save from a second phone with an old copy is refused, not overwritten');
await refused(async () => call(UMP, 'asa.save_score', M1, [[23, 20]], v2, false), /not a possible score/, 'an impossible score is refused by the server');
await refused(async () => call(UMP, 'asa.save_score', M1, [[99, 0]], v2, false), /not a possible score/, 'the old 0-99 hole is closed');
await refused(async () => call(UMP, 'asa.save_score', M1, [[21, 15]], v2, true), /not over/, 'one game does not finish a best-of-three');
await refused(async () => call(UMP2, 'asa.save_score', M1, [[21, 15]], v2, false), 'PT403', 'another umpire cannot score it');
await call(UMP, 'asa.save_score', M1, [[21, 15], [21, 10]], v2, true);
const m1 = await match(M1), nextM = await match(m1.next_match_id);
ok(m1.status === 'finished' && m1.winner_slot === 1 && m1.outcome === 'played', 'umpire finishes the match 2-0');
ok([nextM.entry1_id, nextM.entry2_id].includes(m1.entry1_id) && nextM.status === 'ready', 'the winner moves to the next round straight away, with no page open');
await refused(async () => call(UMP, 'asa.save_score', M1, [[21, 0], [21, 0]], m1.version, false), /finished/, 'a finished match cannot be scored again');
await refused(async () => call(UMP, 'asa.correct_result', M1, [[0, 21], [0, 21]], 'x', m1.version, false), 'PT403', 'an umpire cannot correct a result');
await refused(async () => call(UMP, 'asa.record_outcome', nextM.id, 'walkover', 1, 'x', nextM.version, false), 'PT403', 'an umpire cannot give walkovers');
await refused(async () => call(UMP, 'asa.schedule_match', nextM.id, '1', '2027-03-01T10:00:00Z', nextM.version), 'PT403', 'an umpire cannot move matches');
await refused(async () => call(UMP, 'asa.generate_draw', WS), 'PT403', 'an umpire cannot make draws');
await refused(async () => decide(UMP, md[1].entry_id, 'withdrawn'), 'PT403', 'an umpire cannot withdraw teams');
await refused(async () => as(UMP, `update asa.matches set games = '[]' where id = $1`, [M1]), /permission denied/, 'nobody edits matches directly');

section('history: kept for every change, and cannot be changed');
const hist = await as(ORG, 'select action from asa.events where match_id = $1 order by id', [M1]);
ok(hist.map(h => h.action).join(',') === 'umpire,score,finish', 'organizer sees the history: assigned, scored, finished', hist);
ok((await as(UMP, 'select * from asa.events')).length === 0 && (await as(null, 'select 1 from asa.tournaments')).length === 1, 'umpires and the public cannot read the history');
await refused(async () => sys(`update asa.events set reason = 'edited'`), /cannot be changed/, 'not even the database owner can edit the history');
await refused(async () => sys(`delete from asa.events`), /cannot be changed/, 'or delete it');

section('finishing the knockout and the champion');
const play = async (id, games) => call(ORG, 'asa.save_score', id, games, await mv(id), true);
const r2 = await sys(`select id from asa.matches where category_id = $1 and round = 2 order by position`, [MD]);
await play(r2[0].id, [[21, 10], [21, 10]]);
await play(r2[1].id, [[10, 21], [21, 10], [19, 21]]);
const FIN = (await sys(`select id from asa.matches where category_id = $1 and round = 3`, [MD]))[0].id;
await play(FIN, [[21, 18], [21, 18]]);
const fin = await match(FIN), champ = fin.winner_slot === 1 ? fin.entry1_id : fin.entry2_id;
const pod = await rows(null, 'asa.podium', MD);
ok(pod.length === 4 && pod[0].place === 1 && pod[0].entry_id === champ && pod.filter(p => p.place === 3).length === 2, 'podium: champion, runner-up and two shared thirds', pod);

section('correcting a semifinal after the final: never a silent wrong champion');
const sf = await match(r2[0].id);
await refused(async () => call(ORG, 'asa.correct_result', sf.id, [[10, 21], [10, 21]], '', sf.version, false), /reason/, 'a correction needs a reason');
await refused(async () => call(ORG, 'asa.correct_result', sf.id, [[10, 21], [10, 21]], 'Scoresheet was swapped', sf.version, false), 'PT409', 'changing the winner after the final was played needs confirmation');
await refused(async () => call(ORG, 'asa.correct_result', sf.id, [[10, 21], [10, 21]], 'Scoresheet was swapped', sf.version, null), 'PT409', 'a missing (null) confirmation is not a confirmation');
ok((await match(FIN)).status === 'finished', 'nothing changed while unconfirmed');
await call(ORG, 'asa.correct_result', sf.id, [[10, 21], [10, 21]], 'Scoresheet was swapped', sf.version, true);
const sf2 = await match(sf.id), fin2 = await match(FIN), newW = sf2.entry2_id;
ok(sf2.winner_slot === 2, 'semifinal winner corrected');
ok(fin2.status === 'ready' && fin2.games.length === 0 && [fin2.entry1_id, fin2.entry2_id].includes(newW) && ![fin2.entry1_id, fin2.entry2_id].includes(sf.entry1_id),
  'the final is reset and now has the correct team', fin2);
ok((await rows(null, 'asa.podium', MD)).filter(p => p.place === 1).length === 0, 'no champion is shown until the final is replayed');
const acts = (await as(ORG, `select action, reason from asa.events where match_id in ($1, $2) and action in ('correct', 'reset')`, [sf.id, FIN]));
ok(acts.length === 2 && acts.every(a => a.reason === 'Scoresheet was swapped'), 'the correction and the reset are both in the history with the reason', acts);
await play(FIN, [[21, 5], [21, 5]]);
const fin3 = await match(FIN), champ3 = fin3.winner_slot === 1 ? fin3.entry1_id : fin3.entry2_id;
ok((await rows(null, 'asa.podium', MD))[0].entry_id === champ3, 'after the replay the champion matches the final');
const sfB = await match(r2[1].id);
await call(ORG, 'asa.correct_result', sfB.id, [[10, 21], [21, 10], [18, 21]], 'Typo in game 3', sfB.version, false);
ok((await match(FIN)).status === 'finished', 'a correction that keeps the same winner does not touch the final');

section('extra matches never touch official results');
const X = await call(ORG, 'asa.create_extra_match', MD, md[1].entry_id, md[2].entry_id);
const before = JSON.stringify((await match(M1)).games);
await refused(async () => call(ORG, 'asa.archive_extra_match', M1, 'oops', (await match(M1)).version), /Only extra matches/, 'an official match cannot be removed');
ok(JSON.stringify((await match(M1)).games) === before && (await match(M1)).status === 'finished', 'the official score is untouched');
await refused(async () => call(ORG, 'asa.archive_extra_match', X, 'Not needed', 99), 'PT409', 'archiving checks the version too');
await call(ORG, 'asa.archive_extra_match', X, 'Not needed', (await match(X)).version);
ok((await match(X)).archived_at && (await as(null, 'select id from asa.matches where id = $1', [X])).length === 0, 'the extra match is archived, not deleted, and hidden from the public');

section("round robin: women's singles");
ok(await call(ORG, 'asa.generate_draw', WS) === 6, '4 players: 6 matches');
await call(ORG, 'asa.publish_draw', WS);
const rr = await sys(`select * from asa.matches where category_id = $1 order by round, position`, [WS]);
ok(new Set(rr.map(m => [m.entry1_id, m.entry2_id].sort().join())).size === 6, 'every pair plays exactly once');
section('scheduling: no double-booked courts or players');
const disjoint = rr.find(m => ![rr[0].entry1_id, rr[0].entry2_id].includes(m.entry1_id) && ![rr[0].entry1_id, rr[0].entry2_id].includes(m.entry2_id));
const sharing = rr.find(m => m.id !== rr[0].id && m.id !== disjoint.id);
await call(ORG, 'asa.schedule_match', rr[0].id, 'Court 1', '2027-03-01T10:00:00Z', await mv(rr[0].id));
await refused(async () => call(ORG, 'asa.schedule_match', disjoint.id, 'Court 1', '2027-03-01T10:15:00Z', disjoint.version), 'PT409', 'the same court 15 minutes later is a clash');
await refused(async () => call(ORG, 'asa.schedule_match', sharing.id, 'Court 2', '2027-03-01T10:00:00Z', sharing.version), 'PT409', 'a player cannot be on two courts at once');
ok(await call(ORG, 'asa.schedule_match', disjoint.id, 'Court 2', '2027-03-01T10:00:00Z', disjoint.version) > 0, 'other players on another court is fine');

section('walkover and standings');
await refused(async () => decide(ORG, ws[0], 'withdrawn', 'Injured'), /walkover for their next match/, 'withdrawing with matches left needs walkovers first');
await call(ORG, 'asa.record_outcome', rr[0].id, 'walkover', 1, 'Did not arrive', await mv(rr[0].id), false);
const wo = await match(rr[0].id);
ok(wo.status === 'finished' && wo.outcome === 'walkover' && wo.games.length === 0, 'a walkover is a result type, not a made-up 21-0');
ok((await rows(null, 'asa.podium', WS)).length === 0, 'no podium while matches are left');
const winner1 = {};                                      // the player listed first in the draw wins every played match
for (const m of rr.slice(1)) { await play(m.id, [[21, 12], [21, 12]]); winner1[m.entry1_id] = (winner1[m.entry1_id] || 0) + 1; }
const st = await rows(null, 'asa.standings', WS);
ok(st.length === 4 && st.every(r => r.played === 3), 'standings: four players, three matches each', st);
ok(st.reduce((s, r) => s + r.won, 0) === 6 && st.reduce((s, r) => s + r.lost, 0) === 6, 'six wins and six losses in total');
ok(st[0].rank === 1 && st.every((r, i) => i === 0 || r.won <= st[i - 1].won), 'ranked by wins', st.map(r => r.label + ' ' + r.won));
const woRow = st.find(r => r.entry_id === wo.entry1_id);
ok(woRow.games_won === 2 * (woRow.won - 1), 'a walkover win adds no games', woRow);
ok((await rows(null, 'asa.podium', WS))[0].place === 1, 'podium once every match is done');
await decide(ORG, ws[0], 'withdrawn', 'Injured');
ok((await rows(null, 'asa.standings', WS)).length === 4, 'a player who withdraws after playing keeps their name in the public results');

section('scoring rules: administrator only, never after play');
await refused(async () => call(ORG, 'asa.update_tournament', T, { rules: { bestOf: 1, points: 31, cap: 31 } }, await tv()), 'PT403', 'an organizer cannot change scoring rules');
await refused(async () => call(ADMIN, 'asa.update_tournament', T, { rules: { bestOf: 1, points: 31, cap: 31 } }, await tv()), /after matches have been played/, 'not even the administrator once matches are played');
await refused(async () => call(ADMIN, 'asa.update_tournament', T, { rules: { bestOf: 2, points: 21, cap: 30 } }, await tv()), /check constraint|after matches/, 'nonsense rules are refused');

section('tournament status to the end');
await call(ORG, 'asa.set_tournament_status', T, 'ongoing', await tv(), '');     // registration was closed before the draws
const left = await sys(`select m.id from asa.matches m join asa.categories c on c.id = m.category_id where c.tournament_id = $1 and m.status <> 'finished' and m.kind <> 'extra'`, [T]);
ok(left.length > 0, 'the size-test draws are still unplayed (drafts)');
await refused(async () => call(ORG, 'asa.set_tournament_status', T, 'completed', await tv(), ''), /not finished/, 'cannot complete with unfinished matches');

section('groups then knockout');
{
  const GK = await cat({ name: 'Open Singles Groups', discipline: 'singles', format: 'groups_knockout', group_count: 2, advance: 2, capacity: 16 });
  const ids = [];
  for (let i = 1; i <= 8; i++) ids.push((await rows(ORG, 'asa.add_entry', GK, pl('G-' + i)))[0].entry_id);
  for (const id of ids) await decide(ORG, id, 'approved');
  for (let i = 0; i < 8; i++) await call(ORG, 'asa.set_seed', ids[i], i + 1, await ev(ids[i]));
  ok(await call(ORG, 'asa.generate_draw', GK) === 12, '8 players in 2 groups of 4: 12 group matches');
  const gm = await sys(`select * from asa.matches where category_id = $1`, [GK]);
  const groupOf = {}; gm.forEach(m => { groupOf[m.entry1_id] = m.group_no; groupOf[m.entry2_id] = m.group_no; });
  ok(groupOf[ids[0]] !== groupOf[ids[1]] && groupOf[ids[2]] !== groupOf[ids[3]] && groupOf[ids[0]] === groupOf[ids[3]], 'seeds are spread over the groups (snake: 1 and 4 together, 2 and 3 together)', groupOf);
  ok(gm.every(m => m.kind === 'group' && m.group_no >= 1 && m.group_no <= 2), 'every match belongs to a group');
  await call(ORG, 'asa.publish_draw', GK);
  await refused(async () => call(ORG, 'asa.advance_to_knockout', GK), /not finished/, 'the knockout waits for the groups');
  for (const m of gm) {                                           // the better seed wins every group match
    const better = ids.indexOf(m.entry1_id) < ids.indexOf(m.entry2_id);
    await play(m.id, better ? [[21, 10], [21, 10]] : [[10, 21], [10, 21]]);
  }
  for (const g of [1, 2]) {
    const st = await rows(null, 'asa.standings', GK, g);
    ok(st.length === 4 && st[0].won === 3 && st[3].won === 0, `group ${g} table: 4 players, winner 3-0`, st.map(r => r.label + ' ' + r.won));
  }
  ok(await call(ORG, 'asa.advance_to_knockout', GK) === 3, 'top two of each group: semifinals and a final');
  const ko = await sys(`select * from asa.matches where category_id = $1 and kind = 'knockout' order by round, position`, [GK]);
  const semis = ko.filter(m => m.round === 1);
  ok(semis.length === 2 && semis.every(m => groupOf[m.entry1_id] !== groupOf[m.entry2_id]), 'no semifinal between two players of the same group');
  ok(new Set(semis.flatMap(m => [m.entry1_id, m.entry2_id])).size === 4 && semis.flatMap(m => [m.entry1_id, m.entry2_id]).includes(ids[0]), 'the four who went through include the top seed');
  await refused(async () => call(ORG, 'asa.advance_to_knockout', GK), /already made/, 'the knockout is made only once');
  { const g1 = (await sys(`select * from asa.matches where category_id = $1 and kind = 'group' and status = 'finished' limit 1`, [GK]))[0];
    await refused(async () => call(ORG, 'asa.correct_result', g1.id, [[21, 12], [21, 12]], 'typo', g1.version, false), /knockout was already made/, 'a group correction after the knockout needs confirming');
    ok(await call(ORG, 'asa.correct_result', g1.id, [[21, 12], [21, 12]], 'typo', g1.version, true) > g1.version, 'confirmed, the group correction is saved'); }
  for (const m of semis) await play(m.id, [[21, 15], [21, 15]]);
  const fin = ko.find(m => m.round === 2);
  await play(fin.id, [[21, 19], [21, 19]]);
  ok((await rows(null, 'asa.podium', GK)).filter(p => p.place === 1).length === 1, 'the groups-then-knockout category has a champion');
}

section('venue check-in');
{
  const e = md[1].entry_id;
  await refused(async () => call(null, 'asa.check_in', e, true), /permission denied/, 'the public cannot check anyone in');
  await refused(async () => call(PEND, 'asa.check_in', e, true), 'PT403', 'an unapproved account cannot check anyone in');
  await call(UMP, 'asa.check_in', e, true);
  ok((await sys('select checked_in_at from asa.entries where id = $1', [e]))[0].checked_in_at, 'tournament staff (an umpire) checks a pair in');
  await call(ORG, 'asa.check_in', e, false);
  ok(!(await sys('select checked_in_at from asa.entries where id = $1', [e]))[0].checked_in_at, 'and an organizer can undo it');
  await refused(async () => call(ORG, 'asa.check_in', md[0].entry_id, true), /approved/, 'a rejected registration cannot check in');
  ok((await rows(ORG, 'asa.list_umpires', T)).some(u => u.user_id === UMP), 'organizers see the approved staff they can assign');
  await refused(async () => rows(UMP, 'asa.list_umpires', T), 'PT403', 'umpires cannot list staff');
}

section('ID photos are kept only until their date');
{
  const C = await cat({ name: 'Photo test', discipline: 'singles' });
  await rows(ORG, 'asa.add_entry', C, { ...pl('Photo Person'), id_photo_path: 'abc/photo.jpg', id_check: { age: 30 }, photo_delete_after: '2020-01-01' });
  const due = await rows('service', 'asa.photos_to_delete');
  ok(due.length === 1 && due[0].path === 'abc/photo.jpg', 'a photo past its date is listed for deletion');
  await refused(async () => rows(ORG, 'asa.photos_to_delete'), /permission denied/, 'only the server lists photos');
  await as('service', 'select asa.forget_photos($1::uuid[])', ['{' + due[0].player_id + '}']);
  ok((await rows('service', 'asa.photos_to_delete')).length === 0, 'after deleting the file the photo is forgotten');
  ok((await sys(`select count(*)::int n from storage.buckets where id = 'id-photos' and not public`))[0].n === 1, 'the photo bucket is private');
}

section('registration details: address, Facebook, player photo, references and proof of payment');
{
  const C = await cat({ name: 'Details test', discipline: 'doubles' });
  const who = (n, extra) => ({ ...pl(n), address: 'Iligan City', facebook: 'fb.com/' + n.split(' ')[0].toLowerCase(), photo_path: 'abc/' + n[0] + '.jpg', photo_delete_after: '2020-01-01', ...extra });
  const [r] = await rows(ORG, 'asa.add_entry', C, who('Dan One'), who('Eve Two', { gender: 'male' }), { reference_names: 'Coach Jun', payment_proof_path: 'abc/receipt.pdf', payment_note: 'Bundle of 3' });
  ok(r?.entry_status === 'pending', 'an entry with all the new details is saved');
  const [l] = await rows(ORG, 'asa.list_entries', C);
  ok(l.reference_names === 'Coach Jun' && l.payment_note === 'Bundle of 3' && l.has_payment_proof === true, 'organizers see the references, payment note and that a proof was sent', l);
  ok(l.players[0].address === 'Iligan City' && l.players[0].facebook === 'fb.com/dan' && l.players[1].photo_path === 'abc/E.jpg', 'and each player\'s address, Facebook and photo', l.players);
  ok(!('payment_proof_path' in l), 'the proof file path itself stays on the server');
  const due = await rows('service', 'asa.photos_to_delete');
  ok(due.length === 3 && due.some(d => d.path === 'abc/receipt.pdf'), 'player photos and the proof of payment are deleted after the event too', due);
  await as('service', 'select asa.forget_photos($1::uuid[])', ['{' + [...new Set(due.map(d => d.player_id))].join(',') + '}']);
  ok((await rows('service', 'asa.photos_to_delete')).length === 0, 'and forgotten once the files are gone');
  ok((await rows(ORG, 'asa.add_entry', C, pl('Fay Three'), pl('Gus Four'))).length === 1, 'staff can still add an entry by hand without the details');
  await call(ORG, 'asa.set_payment', r.entry_id, 'paid');
  ok((await sys('select payment_status from asa.entries where id = $1', [r.entry_id]))[0].payment_status === 'paid', 'an organizer marks an entry paid');
  await refused(async () => call(ORG2, 'asa.set_payment', r.entry_id, 'waived'), 'PT403', 'another organizer cannot change payments');
  await refused(async () => call(null, 'asa.set_payment', r.entry_id, 'paid'), /permission denied/, 'the public cannot mark itself paid');
  await refused(async () => call(ORG, 'asa.set_payment', r.entry_id, 'free'), /paid, unpaid or waived/, 'only paid, unpaid or waived');

  section('petitions: everyone registered is listed, players petition until the deadline, organizers decide');
  const list = await rows(null, 'asa.public_entries', T);
  const mine = list.find(x => x.entry_id === r.entry_id);
  ok(mine && mine.status === 'pending' && mine.label === 'Dan One / Eve Two', 'the public sees pending entries too, by name', mine);
  ok(mine && !('address' in mine) && !('email' in mine) && !('phone' in mine), 'but nothing private (no address, email or phone)');
  await refused(async () => call(null, 'asa.file_petition', r.entry_id, { name: 'Pat', contact: 'fb/pat', reason: 'Plays level E in Cagayan.' }), /permission denied/, 'the public cannot file directly (it goes through the website and its anti-bot check)');
  await refused(async () => call('service', 'asa.file_petition', r.entry_id, { name: 'Pat', contact: 'fb/pat', reason: 'no' }), /reason/, 'a petition needs a real reason');
  const P = await call('service', 'asa.file_petition', r.entry_id, { name: 'Pat Cruz', contact: 'fb.com/pat', reason: 'Plays level E in Cagayan de Oro leagues.' });
  ok(P, 'a player files a petition');
  const [pl1] = await rows(ORG, 'asa.list_petitions', T);
  ok(pl1?.entry_label === 'Dan One / Eve Two' && pl1.status === 'open' && pl1.petitioner_contact === 'fb.com/pat', 'organizers see it with who filed it', pl1);
  await refused(async () => rows(ORG2, 'asa.list_petitions', T), 'PT403', 'another organizer cannot see the petitions');
  await refused(async () => rows(null, 'asa.list_petitions', T), /permission denied/, 'the public cannot see the petitions');
  await call(ORG, 'asa.decide_petition', P, 'dismissed', 'Benchmark player confirmed level G.');
  ok((await rows(ORG, 'asa.list_petitions', T))[0].status === 'dismissed', 'an organizer decides it, with a note');
  await refused(async () => call(ORG2, 'asa.decide_petition', P, 'upheld', ''), 'PT403', 'another organizer cannot decide it');
  await call(ORG, 'asa.update_tournament', T, { petition_closes_at: '2020-01-01T00:00:00Z' }, await tv());
  await refused(async () => call('service', 'asa.file_petition', r.entry_id, { name: 'Late Lee', contact: 'fb/lee', reason: 'Too late but trying anyway.' }), /deadline has passed/, 'no petitions after the deadline');
  await call(ORG, 'asa.update_tournament', T, { petition_closes_at: null }, await tv());
  const P2 = await call('service', 'asa.file_petition', r.entry_id, { name: 'Pat Cruz', contact: 'fb.com/pat', reason: 'Here is a screenshot of the results.', photo_path: 'petitions/x.jpg' });
  ok((await rows(ORG, 'asa.list_petitions', T)).find(x => x.id === P2)?.has_photo === true, 'a petition can carry a picture, and organizers see that it has one');
  await refused(async () => call('service', 'asa.file_petition', r.entry_id, { name: 'Pat Cruz', contact: 'FB.com/pat ', reason: 'Filing the same thing again.' }), /already have an open petition/, 'one open petition per registration from the same contact');
  ok(!(await rows('service', 'asa.photos_to_delete')).some(d => d.path === 'petitions/x.jpg'), 'the picture is kept until some days after the event');
  await sys("update asa.tournaments set starts_on = current_date - 60, ends_on = current_date - 60 where id = $1", [T]);
  const gone = (await rows('service', 'asa.photos_to_delete')).find(d => d.path === 'petitions/x.jpg');
  ok(gone && gone.player_id === null, 'then the daily clean-up deletes it (no player attached)', gone);
  await sys("update asa.petitions set photo_path = null where id = $1", [P2]);

  section('the staff dashboard: what needs doing, only for tournaments you run');
  const [dash] = (await rows(ORG, 'asa.staff_dashboard')).filter(x => x.tournament_id === T);
  const pend = (await sys("select count(*)::int n from asa.entries e join asa.categories c on c.id = e.category_id where c.tournament_id = $1 and e.status = 'pending'", [T]))[0].n;
  ok(dash && dash.to_decide === pend && dash.matches > 0, 'the organizer sees their tournament with its counts', dash);
  ok(!(await rows(ORG2, 'asa.staff_dashboard')).some(x => x.tournament_id === T), 'another organizer does not see it');
  ok((await rows(ADMIN, 'asa.staff_dashboard')).some(x => x.tournament_id === T), 'the administrator sees every tournament');
  ok((await rows(ORG, 'asa.entries_to_decide')).filter(x => x.tournament_id === T).length === pend, 'the registrations to decide match the count');
  ok((await rows(ORG2, 'asa.entries_to_decide')).every(x => x.tournament_id !== T), 'and other organizers do not see them');
  await refused(async () => rows(null, 'asa.staff_dashboard'), /permission denied/, 'the public cannot see the dashboard');

  section('categories: a minimum number of entries and benchmark players, both shown to players');
  const MC = await cat({ name: 'Level G Test Doubles', discipline: 'doubles', gender: 'men', capacity: 16, min_entries: 12, benchmark: ' Juan Cruz\nPedro Reyes ' });
  const [mc] = await sys('select min_entries, benchmark from asa.categories where id = $1', [MC]);
  ok(mc.min_entries === 12 && mc.benchmark === 'Juan Cruz\nPedro Reyes', 'a new category keeps its minimum and benchmark players', mc);
  await refused(async () => call(ORG, 'asa.save_category', T, MC, { capacity: 10, min_entries: 12 }, (await sys('select version from asa.categories where id = $1', [MC]))[0].version), /minimum cannot be more/, 'the minimum cannot be above the places');
  await call(ORG, 'asa.save_category', T, MC, { benchmark: 'Ana Lim' }, (await sys('select version from asa.categories where id = $1', [MC]))[0].version);
  ok((await sys('select benchmark from asa.categories where id = $1', [MC]))[0].benchmark === 'Ana Lim', 'benchmark players can be changed');
  for (const n of [1, 2]) await decide(ORG, (await rows(ORG, 'asa.add_entry', MC, pl('Min A' + n), pl('Min B' + n)))[0].entry_id, 'approved');
  await refused(async () => call(ORG, 'asa.generate_draw', MC), /needs at least 12/, 'no draw below the category minimum (the committee lowers it first)');

  section('the administrator deletes a test registration completely');
  const DC = await cat({ name: 'Delete Test Singles', discipline: 'singles', gender: 'men', capacity: 8 });
  const [d1] = await rows(ORG, 'asa.add_entry', DC, pl('Test Tess'));
  await sys("update asa.players set photo_path = 'x/face.jpg', id_photo_path = 'x/id.jpg' where full_name = 'Test Tess'");
  await call('service', 'asa.file_petition', d1.entry_id, { name: 'Pat Cruz', contact: 'fb/pat', reason: 'Testing the delete button too.', photo_path: 'petitions/d.jpg' });
  await refused(async () => call(ORG, 'asa.delete_entry', d1.entry_id), 'PT403', 'an organizer cannot delete registrations');
  await refused(async () => call(null, 'asa.delete_entry', d1.entry_id), /permission denied/, 'the public cannot delete registrations');
  await refused(async () => call(ADMIN, 'asa.delete_entry', d1.entry_id), /Withdraw or reject/, 'a registration still to decide cannot be deleted (audit R3)');
  await decide(ORG, d1.entry_id, 'withdrawn');
  const files = await call(ADMIN, 'asa.delete_entry', d1.entry_id);
  ok(['x/face.jpg', 'x/id.jpg', 'petitions/d.jpg'].every(f => files.includes(f)), 'the administrator deletes it and gets the files to remove', files);
  ok((await sys('select count(*)::int n from asa.entries where id = $1', [d1.entry_id]))[0].n === 0, 'the registration is gone');
  ok((await sys("select count(*)::int n from asa.players where full_name = 'Test Tess'"))[0].n === 0, 'and its player');
  ok((await sys('select count(*)::int n from asa.petitions where entry_id = $1', [d1.entry_id]))[0].n === 0, 'and petitions against it');
  await refused(async () => call(ADMIN, 'asa.delete_entry', (await sys('select entry1_id from asa.matches where entry1_id is not null limit 1'))[0].entry1_id), /Withdraw/, 'an entry in a draw cannot be deleted (withdraw it instead)');

  section('opening private details is recorded');
  const [seen] = await sys('select e.id from asa.entries e join asa.categories c on c.id = e.category_id where c.tournament_id = $1 limit 1', [T]);
  await call(ORG, 'asa.log_private_view', seen.id);
  ok((await sys("select count(*)::int n from asa.events where action = 'private_details_viewed' and after ->> 'entry' = $1", [seen.id]))[0].n === 1, 'the view is in the history');
  await refused(async () => call(null, 'asa.log_private_view', seen.id), /permission denied/, 'the public cannot use it');
  await refused(async () => call(UMP, 'asa.log_private_view', seen.id), 'PT403', 'an umpire cannot open private details');
}

section('Open Play');
{
  await refused(async () => call(null, 'asa.op_create_session', 'Friday', 1, 4), /permission denied/, 'the public cannot start a session');
  await refused(async () => call(PEND, 'asa.op_create_session', 'Friday', 1, 4), 'PT403', 'an unapproved account cannot start a session');
  const S = await call(UMP, 'asa.op_create_session', 'Friday Open Play', 2, 4);
  const pid = {};
  for (const n of ['Ana', 'Ben', 'Cy', 'Di', 'Ed']) pid[n] = await call(UMP, 'asa.op_add_player', S, n);
  await refused(async () => call(UMP, 'asa.op_add_player', S, 'Ana'), /already/, 'the same name cannot join twice');
  const g1 = await call(UMP, 'asa.op_start_game', S, 1);
  const first = (await sys('select players from asa.open_play_games where id = $1', [g1]))[0].players;
  ok(first.length === 4 && !first.includes(pid.Ed), 'court 1 takes the first four in line');
  await refused(async () => call(UMP, 'asa.op_start_game', S, 1), /still playing/, 'a busy court cannot start another game');
  await refused(async () => call(UMP, 'asa.op_start_game', S, 2), /Not enough players/, 'court 2 waits for enough players');
  await refused(async () => call(UMP, 'asa.op_set_player', pid.Ana, 'left'), /on court/, 'a player on court cannot leave mid-game');
  await call(UMP, 'asa.op_finish_game', g1);
  const g2 = await call(UMP, 'asa.op_start_game', S, 1);
  ok((await sys('select players from asa.open_play_games where id = $1', [g2]))[0].players.includes(pid.Ed), 'the one who sat out plays next (fewest games first)');
  ok((await as(null, 'select name from asa.open_play_players where session_id = $1', [S])).length === 5, 'anyone with the link sees the board');
  await call(UMP, 'asa.op_close_session', S);
  await refused(async () => call(UMP, 'asa.op_add_player', S, 'Late'), /closed/, 'a closed session takes no one new');
}

section('the schedule: playing days, the auto-schedule saved in one go, published or not');
{
  await call(ORG, 'asa.update_tournament', T, { schedule_days: [{ date: '2027-03-01', start: '08:00', end: '20:00' }], schedule_public: true }, await tv());
  const tt = (await sys('select schedule_days, schedule_public from asa.tournaments where id = $1', [T]))[0];
  ok(tt.schedule_public === true && tt.schedule_days[0].start === '08:00', 'organizers save the playing days and publish the schedule');
  const open = (await sys(`select m.id from asa.matches m join asa.categories c on c.id = m.category_id where c.tournament_id = $1 and m.status in ('pending','ready') and m.archived_at is null limit 2`, [T])).map(r => r.id);
  const doneId = (await sys(`select m.id from asa.matches m join asa.categories c on c.id = m.category_id where c.tournament_id = $1 and m.status = 'finished' limit 1`, [T]))[0]?.id;
  const rowsIn = [...open.map((id, i) => ({ match: id, court: String(i + 1), at: '2027-03-01T00:00:00Z' })), ...(doneId ? [{ match: doneId, court: '9', at: '2027-03-01T01:00:00Z' }] : [])];
  await refused(async () => call(ORG2, 'asa.apply_schedule', T, rowsIn), 'PT403', 'another organizer cannot schedule this tournament');
  await refused(async () => call(null, 'asa.apply_schedule', T, rowsIn), /permission denied/, 'the public cannot schedule');
  const n = await call(ORG, 'asa.apply_schedule', T, rowsIn);
  ok(n === open.length, 'the auto-schedule sets court and time of the open matches in one go', n);
  ok(open.length === 0 || (await match(open[0])).court === '1', 'the court is saved');
  if (doneId) ok((await match(doneId)).court !== '9', 'a finished match is left alone');
}

section('one person in several categories: no clashes, rest checked by name and birth date, check-in per player');
{
  const A = await cat({ name: 'Triple A Singles', discipline: 'singles' }), B = await cat({ name: 'Triple B Singles', discipline: 'singles' });
  const tim = pl('Triple  Tim', 'male', '2001-02-03'), timAgain = pl('triple tim', 'male', '2001-02-03');     // same person, typed differently
  const ea = [(await rows(ORG, 'asa.add_entry', A, tim))[0].entry_id, (await rows(ORG, 'asa.add_entry', A, pl('Opp A')))[0].entry_id];
  const eb = [(await rows(ORG, 'asa.add_entry', B, timAgain))[0].entry_id, (await rows(ORG, 'asa.add_entry', B, pl('Opp B')))[0].entry_id];
  for (const e of [...ea, ...eb]) await decide(ORG, e, 'approved');
  for (const c of [A, B]) { await call(ORG, 'asa.generate_draw', c); await call(ORG, 'asa.publish_draw', c); }
  const [ma] = await sys('select * from asa.matches where category_id = $1', [A]), [mb] = await sys('select * from asa.matches where category_id = $1', [B]);
  await call(ORG, 'asa.schedule_match', ma.id, '5', '2027-03-02T02:00:00Z', await mv(ma.id));
  await refused(async () => call(ORG, 'asa.schedule_match', mb.id, '6', '2027-03-02T02:00:00Z', await mv(mb.id)), /Triple\s+Tim already plays/, 'the same person cannot play in two categories at once');
  await refused(async () => call(ORG, 'asa.apply_schedule', T, [{ match: mb.id, court: '5', at: '2027-03-02T02:10:00Z' }]), /clashes/, 'the auto-schedule cannot double-book a court or a person either');
  ok(await call(ORG, 'asa.schedule_match', mb.id, '6', '2027-03-02T02:30:00Z', await mv(mb.id)) > 0, 'the next slot is fine');
  await play(ma.id, [[21, 10], [21, 10]]);
  ok(await call(ORG, 'asa.schedule_match', mb.id, '5', '2027-03-02T02:00:00Z', await mv(mb.id)) > 0, 'a finished match no longer holds its court or players');

  const people = await rows(ORG, 'asa.entry_people', T);
  const key = people.find((p) => p.entry_id === ea[0]).person_key;
  ok(people.find((p) => p.entry_id === eb[0]).person_key === key, 'both registrations of the same person share one person key');
  await call(UMP, 'asa.check_in_person', T, key, true);
  ok((await sys('select count(*)::int n from asa.entries where id = any($1) and checked_in_at is not null', [[ea[0], eb[0]]]))[0].n === 2, 'checking in a player marks every entry of theirs as arrived');
  await call(ORG, 'asa.check_in_person', T, key, false);
  ok((await sys('select count(*)::int n from asa.entries where id = any($1) and checked_in_at is not null', [[ea[0], eb[0]]]))[0].n === 0, 'and undoing it clears them');
  await refused(async () => call(null, 'asa.check_in_person', T, key, true), /permission denied/, 'the public cannot check anyone in');

  section('fees as numbers');
  await call(ORG, 'asa.set_tournament_extras', T, { fee_totals: [950, 1800, 2500], rest_slots: 2, latest_start: { U12: '18:00' } });
  const [x] = await rows(ORG, 'asa.tournament_extras', T);
  ok(x.fee_totals.join() === '950,1800,2500' && x.rest_slots === 2 && x.latest_start.U12 === '18:00', 'organizers save the fees, rest and latest start', x);
  await refused(async () => call(ORG, 'asa.record_payment', ea[0], 'paid', -5), /amount/, 'a negative amount is refused');
  await call(ORG, 'asa.record_payment', ea[0], 'paid', 1900);
  ok((await rows(ORG, 'asa.entry_payments', T)).find((p) => p.entry_id === ea[0]).amount_paid === 1900, 'the amount received is kept per entry');
  await refused(async () => call(ORG2, 'asa.entry_payments', T), 'PT403', 'another organizer cannot read the payments');
}

section('every table and podium in one call (asa.tournament_tables) matches the one-by-one calls');
{
  const all = await rows(null, 'asa.tournament_tables', T);
  const cats = await sys(`select c.id, c.format, c.group_count from asa.categories c where c.tournament_id = $1 and c.draw_status = 'published'
                          and exists (select 1 from asa.matches m where m.category_id = c.id and m.kind = 'group')`, [T]);
  ok(cats.length > 0, 'there are published group stages to compare');
  let same = true;
  for (const c of cats) for (const g of c.format === 'groups_knockout' ? Array.from({ length: c.group_count }, (_, i) => i + 1) : [null]) {
    const one = await rows(null, 'asa.standings', c.id, g);
    const got = all.find((r) => r.category_id === c.id && r.standings && r.group_no === g)?.standings ?? [];
    if (JSON.stringify(one.map((r) => r.entry_id)) !== JSON.stringify(got.map((r) => r.entry_id))) same = false;
  }
  ok(same, 'the same group tables, in the same order, as asa.standings');
  const pod = all.filter((r) => r.podium);
  ok(pod.every((r) => Array.isArray(r.podium)), 'one podium row per category');
  const draftOnly = (await sys(`select c.id from asa.categories c where c.tournament_id = $1 and c.draw_status = 'draft' limit 1`, [T]))[0];
  if (draftOnly) ok(!all.some((r) => r.category_id === draftOnly.id && r.standings), 'the public gets no tables of a draft draw');
}

section('a cancelled tournament takes no more results');
await call(ORG, 'asa.set_tournament_status', T, 'cancelled', await tv(), 'Venue flooded');
await refused(async () => call(ORG, 'asa.correct_result', FIN, [[21, 1], [21, 1]], 'late fix', (await match(FIN)).version, false), /cancelled/, 'no corrections after cancelling');
await refused(async () => call(ORG, 'asa.create_extra_match', MD, md[1].entry_id, md[2].entry_id), /cancelled/, 'no new matches after cancelling');

console.log(`\n${passes} passed, ${fails} failed`);
if (fails) process.exit(1);
