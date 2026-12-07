import type { Repo, Account } from "../db/repo.ts";
import { type Filters, type MatchRow, RANKED_RULES, type Rule } from "../types.ts";
import { type WinRate, winRate } from "./stats.ts";
import { seasonOf, type Season } from "./seasons.ts";

export type ModeGroup = "x" | "anarchy" | "turf" | "private";
export type Overview = {
  account: Account | null;
  season: Pick<Season, "id" | "name" | "year">;
  rules: {
    rule: Rule;
    /** Current-season X Power (null = not measured this season yet). */
    xp: number | null;
    delta7d: number | null;
    peakSeason: number | null;
    /** Last X Power of the previous seasons, for context. */
    lastSeasonXp: number | null;
    measuring: { wins: number; losses: number; max: number } | null;
    /** X win rate this season. */
    wr: WinRate;
  }[];
  modes: { mode: ModeGroup; wr: WinRate }[];
  total: WinRate;
  lastMatches: MatchRow[];
};

const DAY = 24 * 3600 * 1000;
const xpOf = (r: { xpBefore: number | null; xpAfter: number | null }) => r.xpAfter ?? r.xpBefore;

/**
 * Your X Power of a rule this season (by the season's dates): only once you have played an X match of that rule
 * since the season began. SplatNet's value wins then (it can be newer than the last synced match); before, it
 * still holds the last season's value, which is given aside as `lastSeason`.
 */
export function currentX(repo: Repo, accountId: string, rule: Rule, now = new Date()): { xp: number | null; lastSeason: number | null } {
  const season = seasonOf(now);
  const start = season.start.toISOString(), end = season.end.toISOString();
  const xs = repo.xMatchesByRule(accountId, rule).filter((r) => xpOf(r) !== null);
  const inSeason = xs.filter((r) => r.playedAt >= start && r.playedAt < end);
  const before = xs.filter((r) => r.playedAt < start);
  const lastSeason = before.length ? xpOf(before[before.length - 1]) : null;
  if (!inSeason.length) return { xp: null, lastSeason };
  const fromSplatnet = repo.getProfile(accountId)?.xCurrent?.[rule as "zones"];
  return { xp: fromSplatnet ?? xpOf(inSeason[inSeason.length - 1]), lastSeason };
}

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
  const profile = repo.getProfile(f.accountId);
  const seasonStart = season.start.toISOString(), seasonEnd = season.end.toISOString();
  const rules = RANKED_RULES.map((rule) => {
    const xs = repo.xMatchesByRule(f.accountId, rule).filter((r) => xpOf(r) !== null);
    const inSeason = xs.filter((r) => r.playedAt >= seasonStart && r.playedAt < seasonEnd);
    const before = xs.filter((r) => r.playedAt < seasonStart);
    const last = inSeason[inSeason.length - 1];
    const xp = currentX(repo, f.accountId, rule, now).xp;
    const cutoff = new Date(now.getTime() - 7 * DAY).toISOString();
    const old = inSeason.filter((r) => r.playedAt <= cutoff);
    const ref = old.length ? old[old.length - 1] : inSeason.find((r) => r.playedAt > cutoff);
    const delta7d = xp !== null && last && ref && ref !== last ? Math.round((xpOf(last)! - xpOf(ref)!) * 10) / 10 : null;
    const peaks = inSeason.flatMap((r) => [r.xpBefore, r.xpAfter]).filter((v): v is number => v !== null);
    const m = profile?.xMeasuring;
    return {
      rule,
      xp,
      delta7d,
      peakSeason: peaks.length ? Math.max(...peaks) : null,
      lastSeasonXp: before.length ? xpOf(before[before.length - 1]) : null,
      measuring: m && m.rule === rule ? { wins: m.wins, losses: m.losses, max: m.max } : null,
      set: profile?.xSet && profile.xSet.rule === rule ? profile.xSet : null,
      wr: winRate(all.filter((m) => m.mode === "x" && m.rule === rule && m.playedAt >= seasonStart && m.playedAt < seasonEnd)),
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
