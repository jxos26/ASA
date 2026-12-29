import type { Standing } from "@/lib/view";

/** A group or round-robin table. Ranked by wins, then head to head, game difference, point difference.
 *  Points won and lost are always shown: with one game per match they decide ties, and players use them to see their chances. */
/** advance: shade the top places; through: once the knockout exists, shade exactly who is in it (ties settled by lot). */
export function StandingsTable({ title, rows, advance, through }: { title: string; rows: Standing[]; advance?: number; through?: Set<string> }) {
  // before the knockout: a tie across the cut is not shaded (the knockout settles it by seed, then by lot)
  const cutTie = !through && !!advance && rows.length > advance && rows[advance - 1]?.rank === rows[advance].rank ? rows[advance].rank : null;
  const goes = (r: Standing) => (through ? through.has(r.entry_id) : !!advance && r.rank <= advance && r.rank !== cutTie);
  const multiGame = rows.some((r) => r.games_won + r.games_lost > r.played);   // the games column only says something when matches have several games
  return (
    <div className="overflow-x-auto rounded-md border bg-card">
      <table className="w-full text-sm">
        <caption className="px-3 pt-3 text-left font-semibold">{title}</caption>
        <thead className="text-xs text-muted-foreground">
          <tr className="border-b">
            <th scope="col" className="px-3 py-2 text-left">#</th>
            <th scope="col" className="px-3 py-2 text-left">Name</th>
            <th scope="col" className="px-2 py-2 text-right" title="Played">P</th>
            <th scope="col" className="px-2 py-2 text-right" title="Won">W</th>
            <th scope="col" className="px-2 py-2 text-right" title="Lost">L</th>
            {multiGame && <th scope="col" className="px-2 py-2 text-right" title="Games won and lost">Games</th>}
            <th scope="col" className="px-2 py-2 text-right" title="Points won and points lost">Points</th>
            <th scope="col" className="px-3 py-2 text-right" title="Point difference: points won minus points lost">+/-</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.entry_id} className={`border-b last:border-0 ${goes(r) ? "bg-asa-green/10" : ""}`}>
              <td className="px-3 py-2 tabular-nums">{r.rank}</td>
              <td className="px-3 py-2 font-medium">{r.label}</td>
              <td className="px-2 py-2 text-right tabular-nums">{r.played}</td>
              <td className="px-2 py-2 text-right tabular-nums">{r.won}</td>
              <td className="px-2 py-2 text-right tabular-nums">{r.lost}</td>
              {multiGame && <td className="px-2 py-2 text-right tabular-nums">{r.games_won}-{r.games_lost}</td>}
              <td className="px-2 py-2 text-right whitespace-nowrap tabular-nums">{r.points_won}-{r.points_lost}</td>
              <td className="px-3 py-2 text-right tabular-nums">{r.points_won - r.points_lost > 0 ? "+" : ""}{r.points_won - r.points_lost}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="px-3 pb-2 text-xs text-muted-foreground">
        Points: won-lost in the group matches. Ties on wins: head-to-head between two pairs, then point difference (+/-).
        {advance || through ? (through ? " Shaded: in the knockout." : ` Shaded: going through to the knockout.${cutTie ? ` Tied at place ${cutTie}: settled by seed, then by lot, when the knockout is made.` : ""}`) : ""}
      </p>
    </div>
  );
}
