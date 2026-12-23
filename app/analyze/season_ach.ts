// The season's 30 achievements (1.9.1): only the season's own matches count, all start from zero with the next one, and
// the badge of a season stays: bronze at 10, silver at 20, gold at 30. Pure.
import type { MatchRow, Rule } from "../types.ts";
import { RANKED_RULES } from "../types.ts";
import type { Season } from "./seasons.ts";
import { seasonOf } from "./seasons.ts";
import { xSetList } from "./set_stakes.ts";
import { buildSessions } from "./sessions.ts";
import { type AchInput, type Family, type Meter, measure } from "./achievements.ts";

export const SEASON_GROUPS = ["rank", "play", "grow"] as const;
export type SeasonGroup = typeof SEASON_GROUPS[number];
export type SeasonTier = "b" | "a" | "o";
export const SEASON_TIERS: Record<SeasonTier, number> = { b: 10, a: 20, o: 30 };
export const seasonTier = (n: number): SeasonTier | null => (n >= 30 ? "o" : n >= 20 ? "a" : n >= 10 ? "b" : null);

type Def = { id: string; group: SeasonGroup; fam: Family; mark: string; max: number };
const def = (group: SeasonGroup, id: string, fam: Family, max: number, mark = String(max)): Def => ({ id, group, fam, max, mark });
export const SEASON_ACH: Def[] = [
  def("rank", "place", "x", 4), def("rank", "sets10", "x", 10), def("rank", "sets30", "x", 30), def("rank", "run", "x", 3), def("rank", "clean", "x", 5, "3–0"),
  def("rank", "xp100", "x", 100, "+100"), def("rank", "up2", "x", 2), def("rank", "up4", "x", 4, "4/4"), def("rank", "best", "x", 1, "MAX"), def("rank", "series", "anarchy", 5),
  def("play", "wins50", "more", 50), def("play", "wins150", "more", 150), def("play", "wins300", "more", 300), def("play", "maps10", "places", 10), def("play", "maps25", "places", 25),
  def("play", "weapons5", "places", 5), def("play", "weapons12", "places", 12), def("play", "modes", "places", 5, "4/4"), def("play", "fest", "more", 5), def("play", "team", "team", 5),
  def("grow", "week1", "sessions", 1), def("grow", "week4", "sessions", 4), def("grow", "week8", "sessions", 8), def("grow", "back1", "revenge", 1), def("grow", "back3", "revenge", 3),
  def("grow", "review", "revenge", 10), def("grow", "fewer", "revenge", 1, "−1"), def("grow", "promise", "sessions", 10), def("grow", "stop", "sessions", 5, "STOP"), def("grow", "green", "sessions", 10),
];
export type SeasonItem = Def & { value: number; pct: number; done: boolean };

const real = (r: MatchRow) => r.durationSec >= 60 && r.deaths != null && r.mode !== "private" && r.outcome !== "excluded";
const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
/** Fewer deaths: matches needed on each side. */
const DEATHS_MIN = 50;
/** What counts as progress in a mode. */
const UP = 50;

/** Everything all the seasons share: `measure` reads the whole history once. */
export type SeasonBase = { rows: MatchRow[]; meters: ReturnType<typeof measure>; gapMin: number; now: Date };
export function seasonBase(d: AchInput): SeasonBase {
  return { rows: d.rows.filter((r) => r.outcome === "win" || r.outcome === "loss").sort((a, b) => a.playedAt.localeCompare(b.playedAt)), meters: measure(d), gapMin: d.gapMin, now: d.now };
}

/** `weeks`: how many full weeks of challenges the season had. */
export function seasonAch(b: SeasonBase, season: Season, weeks = 0): SeasonItem[] {
  const from = season.start.toISOString(), to = season.end.toISOString();
  const rows = b.rows.filter((r) => r.playedAt >= from && r.playedAt < to), won = rows.filter((r) => r.outcome === "win"), before = b.rows.filter((r) => r.playedAt < from);
  const during = (line: string, i = -1) => {
    const m = b.meters[line], x = (Array.isArray(m) ? m[i] : m) as Meter;
    return x.during(from, to);
  };
  const v: Record<string, number> = {};
  // X Power: where the placement put you, and the highest since.
  const x = (list: MatchRow[], rule: Rule) => list.filter((r) => r.mode === "x" && r.rule === rule);
  const first = new Map<Rule, number>(), peak = new Map<Rule, number>();
  for (const rule of RANKED_RULES) {
    for (const r of x(rows, rule)) {
      const p = r.xpAfter ?? (r.set?.placement ? null : r.xpBefore);
      if (p == null) continue;
      if (!first.has(rule)) first.set(rule, r.xpBefore != null && !r.set?.placement ? r.xpBefore : p);
      peak.set(rule, Math.max(peak.get(rule) ?? 0, p));
    }
  }
  const gains = [...peak].map(([rule, p]) => p - first.get(rule)!);
  const prev = seasonOf(new Date(season.start.getTime() - 1)), prevRows = before.filter((r) => r.playedAt >= prev.start.toISOString());
  const sets = xSetList(rows).filter((s) => !s.placement && s.won != null);
  let run = 0, bestRun = 0;
  for (const s of sets) bestRun = Math.max(bestRun, run = s.won ? run + 1 : 0);
  v.place = first.size;
  v.sets10 = v.sets30 = sets.filter((s) => s.won).length;
  v.run = bestRun;
  v.clean = during("clean");
  v.xp100 = Math.max(0, ...gains);
  v.up2 = v.up4 = gains.filter((g) => g >= UP).length;
  v.best = [...peak].some(([rule, p]) => {
    const old = x(prevRows, rule).flatMap((r) => [r.xpBefore ?? 0, r.xpAfter ?? 0]);
    return old.some((o) => o > 0) && p > Math.max(...old);
  }) ? 1 : 0;
  v.series = during("series");

  v.wins50 = v.wins150 = v.wins300 = won.length;
  v.maps10 = v.maps25 = new Set(won.map((r) => r.stageId)).size;
  v.weapons5 = v.weapons12 = new Set(won.map((r) => r.weaponId)).size;
  v.modes = during("modes");
  v.fest = won.filter((r) => r.mode === "fest").length;
  v.team = during("scrims");

  v.week1 = v.week4 = v.week8 = weeks;
  v.back1 = v.back3 = during("revenge");
  v.review = during("review");
  const now = rows.filter(real).map((r) => r.deaths!), old = before.filter(real).slice(-100).map((r) => r.deaths!);
  v.fewer = now.length >= DEATHS_MIN && old.length >= DEATHS_MIN ? Math.max(0, Math.floor((mean(old) - mean(now)) * 10 + 1e-9) / 10) : 0;
  v.promise = during("promise");
  v.stop = during("stop");
  v.green = buildSessions(rows, b.gapMin, b.now).filter((s) => !s.current && s.keys.length >= 3 && s.wins > s.losses).length;
  return SEASON_ACH.map((d) => {
    const value = Math.min(d.max, Math.round((v[d.id] ?? 0) * 10) / 10), done = (v[d.id] ?? 0) >= d.max;
    return { ...d, value, done, pct: done ? 100 : Math.max(0, Math.min(99, Math.floor(value / d.max * 100))) };
  });
}
