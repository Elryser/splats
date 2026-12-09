// Trends (1.3.8): the win % over the last 20 or 50 decided matches, match after match, with its Wilson interval,
// and the season's average as the line to compare with. Anarchy, X and Turf never mix (private battles are left
// out); exempted losses count for neither side. A view only: no alert comes from it.
import type { MatchRow, Mode, Rule } from "../types.ts";
import { seasonOf } from "./seasons.ts";
import { winRate } from "./stats.ts";

export type TrendGroup = "x" | "anarchy" | "turf";
export const TREND_GROUPS: TrendGroup[] = ["x", "anarchy", "turf"];
export const TREND_WINDOWS = [20, 50];
const MAX_POINTS = 400;
const RULE_ORDER: Rule[] = ["zones", "tower", "rainmaker", "clams", "turf"];

const IN_GROUP: Record<TrendGroup, (m: Mode) => boolean> = {
  x: (m) => m === "x",
  anarchy: (m) => m === "anarchy_open" || m === "anarchy_series",
  turf: (m) => m === "turf",
};

export function rollingWinRate(
  rows: MatchRow[],
  o: { group: TrendGroup; rule: Rule | null; window: number; now: Date },
) {
  const mode = rows.filter((r) => IN_GROUP[o.group](r.mode) && r.outcome !== "excluded");
  const rules = RULE_ORDER.filter((x) => mode.some((r) => r.rule === x));
  const ms = mode.filter((r) => !o.rule || r.rule === o.rule).sort((a, b) => a.playedAt.localeCompare(b.playedAt));
  let points = [];
  for (let i = o.window - 1; i < ms.length; i++) {
    const w = winRate(ms.slice(i - o.window + 1, i + 1));
    points.push({ i: i + 1, at: ms[i].playedAt, rate: w.rate!, lo: w.ci.lo, hi: w.ci.hi });
  }
  if (points.length > MAX_POINTS) {
    const step = Math.ceil(points.length / MAX_POINTS);
    points = points.filter((_, k) => (points.length - 1 - k) % step === 0);
  }
  const season = seasonOf(o.now);
  const inSeason = ms.filter((r) => Date.parse(r.playedAt) >= season.start.getTime() && Date.parse(r.playedAt) < season.end.getTime());
  const sw = winRate(inSeason);
  return {
    group: o.group,
    rule: o.rule,
    window: o.window,
    rules,
    n: ms.length,
    need: Math.max(0, o.window - ms.length),
    points,
    season: sw.n ? { rate: sw.rate!, n: sw.n, id: season.id } : null,
  };
}
