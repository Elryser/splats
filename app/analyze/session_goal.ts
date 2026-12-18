// Session goals (idea 3, 1.2): stats to work on, followed live during the session and judged in its report.
// Since 1.3.26, up to 3 at once and counted per match (what you can count while playing); before, one goal per
// 3 minutes of play. Goals are kept with the time they were set, so an old session keeps its own goals and count.
import type { MatchRow } from "../types.ts";

export type GoalStat = "ka" | "deaths" | "specials" | "paint";
export const GOAL_STATS: GoalStat[] = ["ka", "deaths", "specials", "paint"];
/** "match": per match (1.3.26); "per3": per 3 minutes of play (the goals set before). */
export type GoalUnit = "match" | "per3";
export type GoalItem = { stat: GoalStat; target: number; unit: GoalUnit };
/** From `from` on, these goals (an empty list clears them). Entries before 1.3.26 held one { stat, target }. */
export type GoalEntry = { goals?: GoalItem[]; stat?: GoalStat | null; target?: number | null; from: string };
export type ActiveGoal = GoalItem & { from: string };
export type GoalProgress = { stat: GoalStat; target: number; unit: GoalUnit; value: number | null; n: number; met: boolean | null };

/** Goals at the same time: more would not be worked on. */
export const MAX_GOALS = 3;
const PER = 3; // minutes, for the goals set before 1.3.26
const MIN_SEC = 60;
const LOWER_IS_BETTER: Record<GoalStat, boolean> = { ka: false, deaths: true, specials: false, paint: false };

/** The goals of an entry, an old single goal included (counted per 3 minutes). */
function itemsOf(e: GoalEntry): GoalItem[] {
  if (Array.isArray(e.goals)) return e.goals;
  return e.stat && e.target != null ? [{ stat: e.stat, target: e.target, unit: "per3" }] : [];
}

/** The goals in force at a time (a session's start), none when there were none. History oldest first. */
export function goalsAt(history: GoalEntry[], at: string): ActiveGoal[] {
  let cur: GoalEntry | null = null;
  for (const g of history) if (g.from <= at) cur = g;
  return cur ? itemsOf(cur).map((g) => ({ stat: g.stat, target: g.target, unit: g.unit ?? "per3", from: cur!.from })) : [];
}

const statOf = (r: MatchRow, s: GoalStat) =>
  s === "ka" ? (r.kills ?? 0) + (r.assists ?? 0) : s === "deaths" ? r.deaths ?? 0 : s === "specials" ? r.specials ?? 0 : r.paint;
const round = (s: GoalStat, v: number) => (s === "paint" ? Math.round(v) : Math.round(v * 10) / 10);
/** Matches whose stats can be read (not cut short by a disconnection). */
const readable = (rows: MatchRow[]) => rows.filter((r) => r.outcome !== "excluded" && r.durationSec >= MIN_SEC && r.kills != null && r.deaths != null);

/** The stat per match over these matches, or null when none can be read. */
export function perMatch(rows: MatchRow[], s: GoalStat): { value: number | null; n: number } {
  const ok = readable(rows);
  return { value: ok.length ? round(s, ok.reduce((a, r) => a + statOf(r, s), 0) / ok.length) : null, n: ok.length };
}

/** The stat per 3 minutes of play (goals set before 1.3.26). */
export function perThree(rows: MatchRow[], s: GoalStat): { value: number | null; n: number } {
  const ok = readable(rows);
  const min = ok.reduce((a, r) => a + r.durationSec / 60, 0);
  return { value: min ? round(s, (ok.reduce((a, r) => a + statOf(r, s), 0) / min) * PER) : null, n: ok.length };
}

export function goalProgress(goal: ActiveGoal, rows: MatchRow[]): GoalProgress {
  const { value, n } = goal.unit === "per3" ? perThree(rows, goal.stat) : perMatch(rows, goal.stat);
  const met = value == null ? null : LOWER_IS_BETTER[goal.stat] ? value <= goal.target : value >= goal.target;
  return { stat: goal.stat, target: goal.target, unit: goal.unit, value, n, met };
}

/** Your average per match over your last 50 matches, and a target 10 % better, for each stat. */
export function goalSuggestion(rows: MatchRow[]): Record<GoalStat, { avg: number | null; target: number | null }> {
  const recent = rows.filter((r) => r.mode !== "private").slice(-50);
  const out = {} as Record<GoalStat, { avg: number | null; target: number | null }>;
  for (const s of GOAL_STATS) {
    const { value } = perMatch(recent, s);
    out[s] = { avg: value, target: value == null ? null : round(s, value * (LOWER_IS_BETTER[s] ? 0.9 : 1.1)) };
  }
  return out;
}

/** Checks the goals sent by the page: a list of at most MAX_GOALS, one per stat; undefined when not valid. */
export function readGoals(raw: Record<string, unknown>, now: string): GoalEntry | undefined {
  if (!Array.isArray(raw.goals) || raw.goals.length > MAX_GOALS) return undefined;
  const goals: GoalItem[] = [];
  for (const g of raw.goals as Record<string, unknown>[]) {
    const stat = g?.stat as GoalStat;
    if (!GOAL_STATS.includes(stat) || goals.some((x) => x.stat === stat)) return undefined;
    const target = Number(String(g.target ?? "").replace(",", "."));
    if (!Number.isFinite(target) || target <= 0 || target > 5000) return undefined;
    goals.push({ stat, target: round(stat, target), unit: "match" });
  }
  return { goals, from: now };
}

/**
 * The history with a new entry. When no match was played since the last entry, it is replaced: no session
 * started under it, and editing goals several times in a row does not push old sessions' goals out.
 */
export function pushGoals(history: GoalEntry[], entry: GoalEntry, lastMatchAt: string | null): GoalEntry[] {
  const last = history[history.length - 1];
  if (last && (lastMatchAt == null || lastMatchAt < last.from)) return [...history.slice(0, -1), entry];
  return [...history, entry];
}
