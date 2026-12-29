// Rows of the asa tables (supabase/migrations). Only the columns the screens use.
import type { Rules } from "@/lib/scoring";

export type TournamentStatus = "draft" | "upcoming" | "registration_open" | "registration_closed" | "ongoing" | "completed" | "cancelled";

export type Tournament = {
  id: string; slug: string; name: string; description: string; venue: string;
  starts_on: string | null; ends_on: string | null; reg_opens_at: string | null; reg_closes_at: string | null;
  status: TournamentStatus; rules: Rules; poster_path: string | null; fee_note: string; payment_info: string; payment_qr_path: string | null; petition_closes_at: string | null; court_count: number; schedule_days: import("@/lib/schedule").Day[]; schedule_public: boolean; start_time: string | null; match_minutes: number; is_public: boolean; require_id_photo: boolean; photo_keep_days: number; version: number;
};

export type Category = {
  id: string; tournament_id: string; name: string; discipline: "singles" | "doubles";
  gender: "men" | "women" | "mixed" | "open"; level: "novice" | "intermediate" | "advanced" | "open";
  min_age: number | null; max_age: number | null; capacity: number; min_entries: number | null; benchmark: string;
  format: "single_elimination" | "round_robin" | "groups_knockout"; group_count: number; advance: number;
  rules: Rules | null; requirements: string; draw_status: "none" | "draft" | "published"; sort: number; version: number;
};

export type Entry = { id: string; category_id: string; label: string; status: string; seed: number | null; checked_in_at?: string | null };

export type Match = {
  id: string; category_id: string; kind: "knockout" | "group" | "extra"; group_no: number | null; round: number; position: number;
  entry1_id: string | null; entry2_id: string | null; next_match_id: string | null;
  status: "pending" | "ready" | "in_progress" | "finished" | "cancelled";
  outcome: "played" | "walkover" | "retired" | "disqualified" | null; winner_slot: 1 | 2 | null;
  games: number[][]; court: string | null; scheduled_at: string | null; started_at: string | null; finished_at: string | null; umpire_id: string | null; version: number;
  serve: import("@/lib/serve").Serve | null;
};

export const MATCH_COLUMNS =
  "id, category_id, kind, group_no, round, position, entry1_id, entry2_id, next_match_id, status, outcome, winner_slot, games, court, scheduled_at, started_at, finished_at, umpire_id, serve, version";
