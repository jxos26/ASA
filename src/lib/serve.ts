// Who serves and who receives, and where each player stands, worked out from the rallies of a game (BWF Laws of Badminton).
// Shared by the umpire screen and the TV boards, so they always agree.
//   - The serving side serves from its right service court when its score is even, from the left when odd.
//   - Serving side wins the rally: it scores, and its two players swap service courts (the same server serves again).
//   - Receiving side wins the rally: it scores and becomes the serving side; nobody moves.
//   - The receiver is the opposing player in the diagonally opposite court (right court if the server's score is even).

export type Side = 1 | 2;
/** One game: who served first, which player of each side (0 = first named, 1 = partner) started in the right court,
 *  and the rally winners in order ("1121..."). In singles `right` is ignored. */
export type ServeGame = { first: Side; right: [0 | 1, 0 | 1]; rallies: string };
export type Serve = { games: ServeGame[] };

export type ServeNow = {
  score: [number, number];
  server: { side: Side; player: 0 | 1 };
  receiver: { side: Side; player: 0 | 1 };
  /** the court the server serves from */
  court: "right" | "left";
  /** which player of each side stands in the right service court now */
  right: [0 | 1, 0 | 1];
};

const other = (p: 0 | 1): 0 | 1 => (p === 0 ? 1 : 0);

export function serveNow(g: ServeGame): ServeNow {
  const score: [number, number] = [0, 0];
  const right: [0 | 1, 0 | 1] = [g.right[0], g.right[1]];
  let serving: Side = g.first;
  for (const ch of g.rallies) {
    const w: Side = ch === "2" ? 2 : 1;
    score[w - 1]++;
    if (w === serving) right[w - 1] = other(right[w - 1]);   // serving side won: its players swap courts
    else serving = w;                                         // receiving side won: it serves next, nobody moves
  }
  const even = score[serving - 1] % 2 === 0;
  const recv: Side = serving === 1 ? 2 : 1;
  return {
    score, right, court: even ? "right" : "left",
    server: { side: serving, player: even ? right[serving - 1] : other(right[serving - 1]) },
    receiver: { side: recv, player: even ? right[recv - 1] : other(right[recv - 1]) },
  };
}

/** The serve state of the game being played (the last one), or null when the umpire has not set it up. */
export function currentServe(serve: Serve | null | undefined, gamesPlayed: number): ServeNow | null {
  const g = serve?.games?.[Math.max(gamesPlayed, 1) - 1];
  return g ? serveNow(g) : null;
}

/** "Ana Cruz / Ben Lim" -> ["Ana Cruz", "Ben Lim"]; a singles name stays one name. */
export const playersOf = (label: string | null) => (label ?? "").split(" / ").filter(Boolean);
