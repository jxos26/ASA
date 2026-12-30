import { asa } from "@/lib/asa";
import { MATCH_COLUMNS, type Category, type Match, type Tournament } from "@/lib/types";

/** The tournament database as the visitor (cookies) or, for the public cache, with the public key and no cookies. */
export type Db = Awaited<ReturnType<typeof asa>>;

export type Standing = { rank: number; entry_id: string; label: string; played: number; won: number; lost: number; games_won: number; games_lost: number; points_won: number; points_lost: number };
export type Podium = { place: number; entry_id: string; label: string };

export type CategoryView = {
  category: Category;
  entries: { id: string; label: string; status: string; seed: number | null }[];
  matches: Match[];
  lastRound: number;                 // the final's round number (knockout), for round names
  tables: { group: number | null; rows: Standing[] }[];
  podium: Podium[];
};

/**
 * Everything one tournament page shows, as the visitor is allowed to see it (row-level security):
 * the public sees published draws and approved names; staff of the tournament see more.
 */
export async function tournamentView(t: Tournament, client?: Db) {
  const db = client ?? (await asa());
  const { data: cats } = await db.from("categories").select("*").eq("tournament_id", t.id).order("sort").order("name");
  const categories = (cats ?? []) as Category[];
  const ids = categories.map((c) => c.id);
  const [{ data: ents }, { data: ms }] = await Promise.all([
    db.from("entries").select("id, category_id, label, status, seed").in("category_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]),
    db.from("matches").select(MATCH_COLUMNS).in("category_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]).is("archived_at", null)
      .order("round").order("position"),
  ]);
  const entries = (ents ?? []) as (CategoryView["entries"][number] & { category_id: string })[];
  const matches = (ms ?? []) as Match[];
  const label = new Map(entries.map((e) => [e.id, e.label]));

  // every group table and podium in one call (asa.tournament_tables); before that SQL has run, one call per category
  const { data: all, error: noTables } = await db.rpc("tournament_tables", { p_tournament: t.id });
  const rowsOf = (all ?? []) as { category_id: string; group_no: number | null; standings: Standing[] | null; podium: Podium[] | null }[];

  const views: CategoryView[] = await Promise.all(categories.map(async (c) => {
    const mine = matches.filter((m) => m.category_id === c.id);
    const groups = c.format === "groups_knockout" ? Array.from({ length: c.group_count }, (_, i) => i + 1) : c.format === "round_robin" ? [null] : [];
    const hasGroups = mine.some((m) => m.kind === "group");
    const tables = !hasGroups ? []
      : !noTables ? groups.map((g) => ({ group: g, rows: rowsOf.find((r) => r.category_id === c.id && r.standings && r.group_no === g)?.standings ?? [] }))
      : await Promise.all(groups.map(async (g) => ({ group: g, rows: ((await db.rpc("standings", { p_category: c.id, p_group: g })).data ?? []) as Standing[] })));
    const podium = !noTables ? rowsOf.find((r) => r.category_id === c.id && r.podium)?.podium ?? []
      : ((await db.rpc("podium", { p_category: c.id })).data ?? []) as Podium[];
    return {
      category: c,
      entries: entries.filter((e) => e.category_id === c.id),
      matches: mine,
      lastRound: Math.max(0, ...mine.filter((m) => m.kind === "knockout").map((m) => m.round)),
      tables, podium,
    };
  }));
  return { categories: views, labels: Object.fromEntries(label) as Record<string, string> };
}
