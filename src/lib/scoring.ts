// Badminton scoring rules for the screens (instant feedback on the umpire's phone).
// The database (asa.game_state / asa.match_state in supabase-step35.sql) is the referee: it checks every save again.
// Both are tested against the same cases in tests/scoring-cases.json, so they cannot drift apart.

export type Rules = { bestOf: 1 | 3 | 5; points: number; cap: number };
export const STANDARD: Rules = { bestOf: 3, points: 21, cap: 30 };

export type Side = 1 | 2;
/** 'invalid' = impossible score, 'playing' = game not over, 1 | 2 = won by that side */
export type GameState = 'invalid' | 'playing' | Side;

export function gameState(a: number, b: number, r: Rules = STANDARD): GameState {
  const { points: p, cap: c } = r;
  if (!Number.isInteger(a) || !Number.isInteger(b)) return 'invalid';
  const hi = Math.max(a, b), lo = Math.min(a, b), w: Side = a > b ? 1 : 2;
  if (lo < 0 || hi > c) return 'invalid';
  if (hi < p) return 'playing';
  if (c === p) return lo < hi ? w : 'invalid';                  // first to p, no extension
  if (hi === p) return lo <= p - 2 ? w : 'playing';             // 21-19 wins, 21-20 plays on
  if (hi === c) return lo >= c - 2 && lo < c ? w : 'invalid';   // 30-29 and 30-28 win
  return hi - lo === 2 ? w : hi - lo < 2 ? 'playing' : 'invalid';
}

export type MatchState =
  | { ok: true; wins: [number, number]; winner: Side | null; complete: boolean }
  | { ok: false; error: string };

/** games = [[21, 15], [18, 21]], side 1 first. The last game may still be in play. */
export function matchState(games: number[][], r: Rules = STANDARD): MatchState {
  const need = Math.floor(r.bestOf / 2) + 1, wins: [number, number] = [0, 0];
  if (!Array.isArray(games)) return { ok: false, error: 'Scores must be a list of games.' };
  if (games.length > r.bestOf) return { ok: false, error: `A match has at most ${r.bestOf} games.` };
  for (let i = 0; i < games.length; i++) {
    const g = games[i];
    if (!Array.isArray(g) || g.length !== 2 || typeof g[0] !== 'number' || typeof g[1] !== 'number')
      return { ok: false, error: `Game ${i + 1} needs two scores.` };
    if (!Number.isInteger(g[0]) || !Number.isInteger(g[1]) || g[0] < 0 || g[1] < 0 || g[0] > 99 || g[1] > 99)
      return { ok: false, error: `Game ${i + 1}: scores must be whole numbers.` };
    if (wins[0] >= need || wins[1] >= need) return { ok: false, error: `Game ${i + 1} was entered after the match was already won.` };
    const s = gameState(g[0], g[1], r);
    if (s === 'invalid') return { ok: false, error: `Game ${i + 1}: ${g[0]}-${g[1]} is not a possible score.` };
    if (s === 'playing' && i < games.length - 1)
      return { ok: false, error: `Game ${i + 1} (${g[0]}-${g[1]}) is not finished, so the next game cannot start.` };
    if (s !== 'playing') wins[s - 1]++;
  }
  const winner: Side | null = wins[0] >= need ? 1 : wins[1] >= need ? 2 : null;
  return { ok: true, wins, winner, complete: winner !== null };
}
