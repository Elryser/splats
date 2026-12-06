// Session goal (idea 3, 1.2): one stat to work on, per 3 minutes, followed live during the session and
// judged in its report. Goals are kept with the time they were set, so an old session keeps its own goal.
import type { MatchRow } from "../types.ts";

export type GoalStat = "ka" | "deaths" | "specials" | "paint";
export const GOAL_STATS: GoalStat[] = ["ka", "deaths", "specials", "paint"];
/** A goal from `from` on; stat null clears the goal. */
export type Goal = { stat: GoalStat | null; target: number | null; from: string };
export type ActiveGoal = { stat: GoalStat; target: number; from: string };
export type GoalProgress = { stat: GoalStat; target: number; value: number | null; n: number; met: boolean | null };

const PER = 3; // minutes
const MIN_SEC = 60;
const LOWER_IS_BETTER: Record<GoalStat, boolean> = { ka: false, deaths: true, specials: false, paint: false };

/** The goal in force at a time (a session's start), or null. History oldest first. */
export function goalAt(history: Goal[], at: string): ActiveGoal | null {
  let cur: Goal | null = null;
  for (const g of history) if (g.from <= at) cur = g;
  return cur && cur.stat && cur.target != null ? { stat: cur.stat, target: cur.target, from: cur.from } : null;
}

const statOf = (r: MatchRow, s: GoalStat) =>
  s === "ka" ? (r.kills ?? 0) + (r.assists ?? 0) : s === "deaths" ? r.deaths ?? 0 : s === "specials" ? r.specials ?? 0 : r.paint;
const round = (s: GoalStat, v: number) => (s === "paint" ? Math.round(v) : Math.round(v * 10) / 10);

/** The stat per 3 minutes over these matches, or null when none can be read. */
export function perThree(rows: MatchRow[], s: GoalStat): { value: number | null; n: number } {
  const ok = rows.filter((r) => r.outcome !== "excluded" && r.durationSec >= MIN_SEC && r.kills != null && r.deaths != null);
  const min = ok.reduce((a, r) => a + r.durationSec / 60, 0);
  return { value: min ? round(s, (ok.reduce((a, r) => a + statOf(r, s), 0) / min) * PER) : null, n: ok.length };
}

export function goalProgress(goal: ActiveGoal, rows: MatchRow[]): GoalProgress {
  const { value, n } = perThree(rows, goal.stat);
  const met = value == null ? null : LOWER_IS_BETTER[goal.stat] ? value <= goal.target : value >= goal.target;
  return { stat: goal.stat, target: goal.target, value, n, met };
}

/** Your average per 3 minutes over your last 50 matches, and a target 10 % better, for each stat. */
export function goalSuggestion(rows: MatchRow[]): Record<GoalStat, { avg: number | null; target: number | null }> {
  const recent = rows.filter((r) => r.mode !== "private").slice(-50);
  const out = {} as Record<GoalStat, { avg: number | null; target: number | null }>;
  for (const s of GOAL_STATS) {
    const { value } = perThree(recent, s);
    out[s] = { avg: value, target: value == null ? null : round(s, value * (LOWER_IS_BETTER[s] ? 0.9 : 1.1)) };
  }
  return out;
}

/** Checks a goal sent by the page; undefined when it is not valid. */
export function readGoal(raw: Record<string, unknown>, now: string): Goal | undefined {
  if (raw.stat == null) return { stat: null, target: null, from: now };
  if (!GOAL_STATS.includes(raw.stat as GoalStat)) return undefined;
  const target = Number(String(raw.target ?? "").replace(",", "."));
  if (!Number.isFinite(target) || target <= 0 || target > 5000) return undefined;
  return { stat: raw.stat as GoalStat, target: round(raw.stat as GoalStat, target), from: now };
}
