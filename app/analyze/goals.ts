// XP goals per rule (spec §4.2 screen 11): the target and the projection at the current pace.
import type { Rule } from "../types.ts";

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
