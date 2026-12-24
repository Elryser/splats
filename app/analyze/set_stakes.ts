// What an X set is worth (1.3.7): the X Power a set moved by for each final score (3-0 to 0-3), from your own
// finished sets at the same moment of the season, and the share of sets you must win to climb. X Power only
// moves at the end of a set: a set's change is the power after its last match minus the power before its
// first. All four rules together (one rating system), placement sets left out.
import type { MatchRow } from "../types.ts";
import { seasonOf } from "./seasons.ts";
import { put } from "./group.ts";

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

/** One X set as the Match X page lists it (1.4). */
export type XSetRow = {
  rule: string;
  start: string;
  at: string;
  score: string;
  /** null: still going, or its end is missing. */
  won: boolean | null;
  placement: boolean;
  /** false when its first match is missing (SplatNet keeps 50 matches): its change cannot be told. */
  whole: boolean;
  before: number | null;
  after: number | null;
  xp: number | null;
  matches: { key: string; outcome: string; stageId: string; stageName: string; knockout: boolean }[];
};

/** Every X set, oldest first: the matches of one rule in order, from a set's first match to the one that ends it. */
export function xSetList(rows: MatchRow[]): XSetRow[] {
  const out: XSetRow[] = [];
  const byRule = new Map<string, MatchRow[]>();
  for (const r of rows) {
    if (r.mode !== "x" || !r.set) continue;
    put(byRule, r.rule, r);
  }
  const push = (ms: MatchRow[]) => {
    if (!ms.length) return;
    const first = ms[0], last = ms[ms.length - 1], s = last.set!;
    const ended = s.wins >= s.maxWins || s.losses >= s.maxLosses;
    const before = first.xpBefore ?? null, after = last.xpAfter ?? null;
    const whole = first.set!.wins + first.set!.losses === 1 && ms.length === s.wins + s.losses;
    out.push({
      rule: last.rule, start: first.playedAt, at: last.playedAt, score: `${s.wins}-${s.losses}`,
      won: ended ? s.wins >= s.maxWins : null, placement: !!s.placement, whole, before, after,
      xp: whole && before != null && after != null ? Math.round((after - before) * 10) / 10 : null,
      matches: ms.map((m) => ({ key: m.key, outcome: m.outcome, stageId: m.stageId, stageName: m.stageName, knockout: !!m.knockout })),
    });
  };
  for (const ms of byRule.values()) {
    ms.sort((a, b) => a.playedAt.localeCompare(b.playedAt));
    let cur: MatchRow[] = [];
    for (const m of ms) {
      const s = m.set!;
      if (s.wins + s.losses === 1) { // a set starts here, whatever came before
        push(cur);
        cur = [];
      }
      cur.push(m);
      if (s.wins < s.maxWins && s.losses < s.maxLosses) continue;
      push(cur);
      cur = [];
    }
    push(cur);
  }
  return out.sort((a, b) => a.at.localeCompare(b.at));
}

/** The finished sets whose change is known, placement left out. */
export function xSets(rows: MatchRow[]): XSet[] {
  return xSetList(rows).filter((s) => s.won != null && s.whole && !s.placement && s.before != null && s.after != null)
    .map((s) => ({ score: s.score, won: s.won!, xp: s.after! - s.before!, week: weekOf(s.at), rule: s.rule, at: s.at }));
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
