// A trial (1.5): "steady reticle", "new warm-up"... Started once, it marks every match that fits (the weapon and the
// mode chosen with it) until it is stopped, and is compared with your matches of the 90 days before it. Nothing is
// written on the matches: a trial is a stretch of time with a filter. One runs at a time.
import type { MatchRow, Mode } from "../types.ts";
import { MIN_DURATION_SEC } from "./performance.ts";
import { winRate } from "./stats.ts";

export const TRIAL_GROUPS: Record<string, Mode[]> = { x: ["x"], anarchy: ["anarchy_open", "anarchy_series"], turf: ["turf", "fest"], private: ["private"] };
export type Trial = { id: string; name: string; from: string; to: string | null; group: string | null; weaponId: string | null };

const BACK_DAYS = 90, DAY = 86_400_000;
/** Matches on each side before a stat is judged, as everywhere in SPLATS. */
const MIN_N = 10;
export const MAX_TRIALS = 40;
export const trialsKey = (acc: string) => `trials:${acc}`;

export function readTrials(raw: string | null): Trial[] {
  try {
    const v = JSON.parse(raw ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x?.id === "string" && typeof x.name === "string" && typeof x.from === "string") : [];
  } catch {
    return [];
  }
}

export function cleanTrial(raw: Record<string, unknown>): { name: string; group: string | null; weaponId: string | null } | null {
  const name = typeof raw.name === "string" ? raw.name.replace(/\s+/g, " ").trim().slice(0, 40) : "";
  if (!name) return null;
  return {
    name,
    group: typeof raw.group === "string" && Object.hasOwn(TRIAL_GROUPS, raw.group) ? raw.group : null,
    weaponId: typeof raw.weaponId === "string" && raw.weaponId ? raw.weaponId.slice(0, 80) : null,
  };
}

/** Starts one: the trial still running, if any, stops at the same moment. */
export function startTrial(list: Trial[], t: { name: string; group: string | null; weaponId: string | null }, now: Date, id: string): Trial[] {
  return [...stopTrial(list, now), { id, ...t, from: now.toISOString(), to: null }].slice(-MAX_TRIALS);
}
export const stopTrial = (list: Trial[], now: Date): Trial[] => list.map((x) => (x.to ? x : { ...x, to: now.toISOString() }));

const fits = (t: Trial, m: MatchRow) => (!t.group || TRIAL_GROUPS[t.group]?.includes(m.mode)) && (!t.weaponId || m.weaponId === t.weaponId);
export const inTrial = (t: Trial, m: MatchRow) => fits(t, m) && m.playedAt >= t.from && (!t.to || m.playedAt < t.to);

/** Two means of per-match rates: the gap is sure when it is beyond 1.96 standard errors, from MIN_N on each side. */
export function meanGap(a: number[], b: number[]) {
  const s = (v: number[]) => {
    const m = v.reduce((x, y) => x + y, 0) / v.length;
    return { m, v: v.length > 1 ? v.reduce((x, y) => x + (y - m) ** 2, 0) / (v.length - 1) : 0 };
  };
  if (!a.length || !b.length) return { a: a.length ? s(a).m : null, b: b.length ? s(b).m : null, sure: false, few: true };
  const x = s(a), y = s(b), se = Math.sqrt(x.v / a.length + y.v / b.length), few = a.length < MIN_N || b.length < MIN_N;
  return { a: x.m, b: y.m, few, sure: !few && se > 1e-9 && Math.abs(x.m - y.m) / se >= 1.96 };
}

/** About how many matches a gap of this size needs before chance can be ruled out; null when it is under 2 points. */
export function matchesNeeded(rate: number, ref: number): number | null {
  const gap = Math.abs(rate - ref);
  return gap < 0.02 ? null : Math.ceil((1.96 ** 2 * ref * (1 - ref)) / gap ** 2 / 10) * 10;
}

const STATS = [
  { id: "ka", more: true, of: (m: MatchRow) => (m.kills ?? 0) + (m.assists ?? 0) },
  { id: "deaths", more: false, of: (m: MatchRow) => m.deaths ?? 0 },
  { id: "specials", more: true, of: (m: MatchRow) => m.specials ?? 0 },
] as const;

/** `rows`: every match of the account. */
export function trialReport(rows: MatchRow[], t: Trial) {
  const start = new Date(Date.parse(t.from) - BACK_DAYS * DAY).toISOString();
  const mine = rows.filter((m) => inTrial(t, m));
  const before = rows.filter((m) => fits(t, m) && m.playedAt >= start && m.playedAt < t.from);
  const timed = (l: MatchRow[]) => l.filter((m) => m.kills != null && m.durationSec >= MIN_DURATION_SEC);
  const withWr = winRate(mine), without = winRate(before);
  return {
    ...t,
    n: mine.length,
    last: mine.slice(-12).map((m) => ({ key: m.key, outcome: m.outcome, playedAt: m.playedAt })),
    with: withWr,
    without,
    needed: withWr.rate != null && without.rate != null && without.n >= MIN_N ? matchesNeeded(withWr.rate, without.rate) : null,
    stats: STATS.map((s) => {
      const per = (l: MatchRow[]) => timed(l).map((m) => s.of(m) / (m.durationSec / 60));
      const g = meanGap(per(mine), per(before));
      const better = g.a != null && g.b != null && (g.a > g.b) === s.more;
      return { stat: s.id, with: g.a, without: g.b, verdict: g.few ? "few" : !g.sure ? "unsure" : better ? "better" : "worse" };
    }),
  };
}
