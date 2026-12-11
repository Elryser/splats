// XP goals per rule (spec §4.2 screen 11): the target and the projection at the current pace.
import type { Rule } from "../types.ts";
import { seasonOf } from "./seasons.ts";

const RULES: Rule[] = ["zones", "tower", "rainmaker", "clams"];
export const GOAL_MIN = 500, GOAL_MAX = 5000;
/** Points of the XP curve the pace is measured on. */
export const PACE_WINDOW = 30;

export type Goals = Partial<Record<Rule, number>>;

export function cleanGoals(raw: unknown): Goals {
  const out: Goals = {};
  if (!raw || typeof raw !== "object") return out;
  for (const r of RULES) {
    const v = Math.round(Number((raw as Record<string, unknown>)[r]));
    if (Number.isFinite(v) && v >= GOAL_MIN && v <= GOAL_MAX) out[r] = v;
  }
  return out;
}

/** Least-squares slope (XP per match) over the last PACE_WINDOW points; no projection when it is not positive. */
export function projectGoal(points: { xp: number }[], current: number | null, target: number) {
  const ys = points.slice(-PACE_WINDOW).map((p) => p.xp);
  let perMatch: number | null = null;
  if (ys.length >= 2) {
    const n = ys.length, mx = (n - 1) / 2, my = ys.reduce((a, b) => a + b, 0) / n;
    let num = 0, den = 0;
    ys.forEach((y, i) => {
      num += (i - mx) * (y - my);
      den += (i - mx) ** 2;
    });
    perMatch = Math.round((num / den) * 10) / 10;
  }
  if (current != null && current >= target) return { reached: true, perMatch, matches: 0 };
  const matches = current != null && perMatch != null && perMatch > 0 ? Math.ceil((target - current) / perMatch) : null;
  return { reached: false, perMatch, matches };
}

export type SetPlan = {
  /** Average X Power a set won brings, and a set lost takes (null under 3 sets lost). */
  gain: number;
  loss: number | null;
  /** Share of sets won (null under 5 sets). */
  winRate: number | null;
  /** Sets to win to reach the goal. */
  setsWon: number;
  /** Sets to play at your current set win rate (null when that rate does not climb). */
  atPace: number | null;
  /** Days left in the season, and sets to play per day at your pace. */
  days: number;
  perDay: number | null;
};

/** The goal in sets (1.3.11), from the rule's finished sets, oldest first: the latest 10 won and 10 lost, the latest
 * 20 for the win rate. Null once reached, or under 3 sets won. */
export function setPlan(sets: { won: boolean; xp: number }[], current: number | null, target: number, now: Date): SetPlan | null {
  if (current == null || current >= target) return null;
  const won = sets.filter((x) => x.won).slice(-10).map((x) => x.xp);
  const lost = sets.filter((x) => !x.won).slice(-10).map((x) => -x.xp);
  if (won.length < 3) return null;
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const gain = Math.round(mean(won) * 10) / 10;
  const loss = lost.length >= 3 ? Math.round(mean(lost) * 10) / 10 : null;
  const recent = sets.slice(-20);
  const winRate = recent.length >= 5 ? recent.filter((x) => x.won).length / recent.length : null;
  const left = target - current;
  const perSet = winRate !== null && loss !== null ? winRate * gain - (1 - winRate) * loss : null;
  const atPace = perSet !== null && perSet > 0 ? Math.ceil(left / perSet) : null;
  const days = Math.max(1, Math.ceil((seasonOf(now).end.getTime() - now.getTime()) / 86_400_000));
  return {
    gain, loss, winRate, setsWon: Math.ceil(left / gain), atPace, days,
    perDay: atPace === null ? null : Math.round((atPace / days) * 10) / 10,
  };
}
