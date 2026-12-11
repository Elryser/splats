// What an X set is worth (1.3.7): the X Power a set moved by for each final score (3-0 to 0-3), from your own
// finished sets at the same moment of the season, and the share of sets you must win to climb. X Power only
// moves at the end of a set: a set's change is the power after its last match minus the power before its
// first. All four rules together (one rating system), placement sets left out.
import type { MatchRow } from "../types.ts";
import { seasonOf } from "./seasons.ts";

const WEEK = 7 * 86_400_000;
/** "Same moment": the set ended this many weeks around the current week of the season. */
const AROUND = 1;
/** Under this many sets of a score at that moment, every set of that score is used. */
const MIN_SETS = 3;
const SCORES = ["3-0", "3-1", "3-2", "2-3", "1-3", "0-3"] as const;

type XSet = { score: string; won: boolean; xp: number; week: number; rule: string; at: string };

export type SetStakes = {
  /** Current week of the season, from 0. */
  week: number;
  /** Median X Power change per final score; from: "moment" (around this week) or "all" (every set). */
  scores: { score: typeof SCORES[number]; won: boolean; n: number; xp: number | null; from: "moment" | "all" }[];
  /** Share of sets to win so the expected change is 0: average loss / (average gain + average loss). */
  breakEven: number | null;
  /** Sets won and lost behind breakEven. */
  won: number;
  lost: number;
};

const weekOf = (iso: string) => {
  const d = new Date(iso);
  return Math.floor((d.getTime() - seasonOf(d).start.getTime()) / WEEK);
};
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Finished X sets: matches of one rule in order, from the set's first match to the one that ends it. */
export function xSets(rows: MatchRow[]): XSet[] {
  const out: XSet[] = [];
  const byRule = new Map<string, MatchRow[]>();
  for (const r of rows) {
    if (r.mode !== "x" || !r.set || r.set.placement) continue;
    byRule.set(r.rule, [...(byRule.get(r.rule) ?? []), r]);
  }
  for (const ms of byRule.values()) {
    ms.sort((a, b) => a.playedAt.localeCompare(b.playedAt));
    let cur: MatchRow[] = [];
    for (const m of ms) {
      const s = m.set!;
      if (s.wins + s.losses === 1) cur = []; // a set starts here, whatever came before
      cur.push(m);
      if (s.wins < s.maxWins && s.losses < s.maxLosses) continue;
      const first = cur[0], last = m;
      const whole = first.set!.wins + first.set!.losses === 1 && cur.length === s.wins + s.losses;
      if (whole && first.xpBefore != null && last.xpAfter != null) {
        out.push({
          score: `${s.wins}-${s.losses}`, won: s.wins >= s.maxWins, xp: last.xpAfter - first.xpBefore, week: weekOf(last.playedAt),
          rule: last.rule, at: last.playedAt,
        });
      }
      cur = [];
    }
  }
  return out;
}

export function setStakes(rows: MatchRow[], now = new Date()): SetStakes {
  const sets = xSets(rows);
  const week = weekOf(now.toISOString());
  const near = sets.filter((s) => Math.abs(s.week - week) <= AROUND);
  const scores = SCORES.map((score) => {
    const moment = near.filter((s) => s.score === score);
    const pool = moment.length >= MIN_SETS ? moment : sets.filter((s) => s.score === score);
    return {
      score, won: score.startsWith("3"), n: pool.length,
      xp: pool.length ? Math.round(median(pool.map((s) => s.xp)) * 10) / 10 : null,
      from: (moment.length >= MIN_SETS ? "moment" : "all") as "moment" | "all",
    };
  });
  const enough = (xs: XSet[]) => xs.filter((s) => s.won).length >= MIN_SETS && xs.filter((s) => !s.won).length >= MIN_SETS;
  const base = enough(near) ? near : sets;
  const gains = base.filter((s) => s.won).map((s) => s.xp), losses = base.filter((s) => !s.won).map((s) => -s.xp);
  const g = gains.length ? mean(gains) : 0, l = losses.length ? mean(losses) : 0;
  return {
    week, scores,
    breakEven: gains.length && losses.length && g + l > 0 ? l / (g + l) : null,
    won: gains.length, lost: losses.length,
  };
}
