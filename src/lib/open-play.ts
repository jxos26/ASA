import { asa } from "@/lib/asa";

export type OpSession = { id: string; name: string; courts: number; players_per_court: number; status: "open" | "closed"; created_at: string };
export type OpPlayer = { id: string; name: string; status: "waiting" | "playing" | "resting" | "left"; games_played: number; waiting_since: string };
export type OpGame = { id: string; court: number; players: string[]; started_at: string; finished_at: string | null };

/** One Open Play session with its players and the games on court now. */
export async function openPlay(id: string) {
  const db = await asa();
  const [{ data: s }, { data: p }, { data: g }] = await Promise.all([
    db.from("open_play_sessions").select("*").eq("id", id).maybeSingle(),
    db.from("open_play_players").select("id, name, status, games_played, waiting_since").eq("session_id", id),
    db.from("open_play_games").select("id, court, players, started_at, finished_at").eq("session_id", id).is("finished_at", null),
  ]);
  if (!s) return null;
  const players = (p ?? []) as OpPlayer[];
  const line = players.filter((x) => x.status === "waiting").sort((a, b) => a.games_played - b.games_played || a.waiting_since.localeCompare(b.waiting_since));
  return { session: s as OpSession, players, line, games: (g ?? []) as OpGame[], name: new Map(players.map((x) => [x.id, x.name])) };
}

export async function openSessions() {
  const { data } = await (await asa()).from("open_play_sessions").select("*").eq("status", "open").order("created_at", { ascending: false });
  return (data ?? []) as OpSession[];
}
