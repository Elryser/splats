import type { Repo, Account } from "../db/repo.ts";
import { type Filters, type MatchRow, RANKED_RULES, type Rule } from "../types.ts";
import { type WinRate, winRate } from "./stats.ts";
import { seasonOf, type Season } from "./seasons.ts";

export type ModeGroup = "x" | "anarchy" | "turf" | "private";
export type Overview = {
  account: Account | null;
  season: Pick<Season, "id" | "name" | "year">;
  rules: { rule: Rule; xp: number | null; delta7d: number | null; peakSeason: number | null; mmr: number | null; wr: WinRate }[];
  modes: { mode: ModeGroup; wr: WinRate }[];
  total: WinRate;
  lastMatches: MatchRow[];
};

const DAY = 24 * 3600 * 1000;
const xpOf = (r: { xpBefore: number | null; xpAfter: number | null }) => r.xpAfter ?? r.xpBefore;

export function groupOf(mode: MatchRow["mode"]): ModeGroup | null {
  if (mode === "x") return "x";
  if (mode === "anarchy_open" || mode === "anarchy_series") return "anarchy";
  if (mode === "turf" || mode === "fest") return "turf";
  if (mode === "private") return "private";
  return null;
}

export function buildOverview(repo: Repo, f: Filters, now = new Date()): Overview {
  const season = seasonOf(now);
  const all = repo.allMatches(f);
  const rules = RANKED_RULES.map((rule) => {
    const xs = repo.xMatchesByRule(f.accountId, rule).filter((r) => xpOf(r) !== null);
    const last = xs[xs.length - 1];
    const xp = last ? xpOf(last) : null;
    const cutoff = new Date(now.getTime() - 7 * DAY).toISOString();
    const before = xs.filter((r) => r.playedAt <= cutoff);
    const ref = before.length ? before[before.length - 1] : xs.find((r) => r.playedAt > cutoff);
    const delta7d = xp !== null && ref && ref !== last ? Math.round((xp - xpOf(ref)!) * 10) / 10 : null;
    const inSeason = xs.filter((r) => r.playedAt >= season.start.toISOString() && r.playedAt < season.end.toISOString());
    const peaks = inSeason.flatMap((r) => [r.xpBefore, r.xpAfter]).filter((v): v is number => v !== null);
    const mmrs = repo.mmrPoints(f.accountId, rule);
    return {
      rule,
      xp,
      delta7d,
      peakSeason: peaks.length ? Math.max(...peaks) : null,
      mmr: mmrs.length ? mmrs[mmrs.length - 1].value : null,
      wr: winRate(all.filter((m) => m.mode === "x" && m.rule === rule)),
    };
  });
  const groups: ModeGroup[] = ["x", "anarchy", "turf", "private"];
  return {
    account: repo.getAccount(f.accountId),
    season: { id: season.id, name: season.name, year: season.year },
    rules,
    modes: groups.map((mode) => ({ mode, wr: winRate(all.filter((m) => groupOf(m.mode) === mode)) })),
    total: winRate(all),
    lastMatches: repo.listMatches(f, { limit: 8, offset: 0 }),
  };
}
