import { notFound } from "next/navigation";
import { asa } from "@/lib/asa";
import { publicTournament } from "@/lib/public";
import { playersOf } from "@/lib/serve";
import { tournamentView } from "@/lib/view";

export type Registered = { entry_id: string; category_id: string; label: string; clubs: string; status: string };

/**
 * Everything the public tournament pages show: the tournament, its categories with draws and results, everyone registered
 * (names and clubs only), and the numbers for the stats row. Staff also get hidden tournaments (preview).
 */
export async function loadTournament(slug: string) {
  const t = await publicTournament(slug, { preview: true });
  if (!t) notFound();
  const [view, { data: reg }] = await Promise.all([tournamentView(t), (await asa()).rpc("public_entries", { p_tournament: t.id })]);
  const registered = (reg ?? []) as Registered[];
  const matches = view.categories.flatMap((v) => v.matches.filter((m) => m.kind !== "extra").map((m) => ({ m, v })));
  const people = new Set(registered.flatMap((r) => playersOf(r.label).map((n) => n.trim().toLowerCase())));
  return {
    t, ...view, registered,
    stats: {
      categories: view.categories.length,
      players: people.size,
      entries: registered.length,
      matches: matches.length,
      played: matches.filter(({ m }) => m.status === "finished").length,
    },
    /** every player's name, A to Z, for the search suggestions */
    names: [...new Set(registered.flatMap((r) => playersOf(r.label)))].sort((a, b) => a.localeCompare(b)),
    hidden: !t.is_public || t.status === "draft",
  };
}

export type TournamentData = Awaited<ReturnType<typeof loadTournament>>;
