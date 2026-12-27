// What the home page shows under each mode button: X (current-season XP is in the overview),
// Anarchy (ranks, power, series in progress, Series vs Open this season), Turf (turf inked, paint), Private (per rule).
import type { Repo } from "../db/repo.ts";
import type { MatchRow, Rule } from "../types.ts";
import { RANKED_RULES } from "../types.ts";
import { seasonOf } from "./seasons.ts";
import { type WinRate, winRate } from "./stats.ts";
import { type TurfShare, turfShare } from "./turf.ts";

export type ModeGroupId = "x" | "anarchy" | "turf" | "private";

export type ModeSummary = {
  group: ModeGroupId;
  season: WinRate;
  matches: number;
  rank?: string | null;
  rankMax?: string | null;
  power?: number | null;
  series?: { wins: number; losses: number; maxWins: number; maxLosses: number; promo: boolean } | null;
  seriesWr?: WinRate;
  /** Series Weapon Power of the weapon of the last Series match: now, and its best this season. */
  seriesPower?: { weaponId: string; weaponName: string; power: number; best: number } | null;
  openWr?: WinRate;
  paintTotal?: number | null;
  avgPaint?: number | null;
  /** Turf War: the share of the ground this season (1.9.4). */
  share?: TurfShare | null;
  byRule?: { rule: Rule; wr: WinRate }[];
};

const IN: Record<ModeGroupId, (m: MatchRow) => boolean> = {
  x: (m) => m.mode === "x",
  anarchy: (m) => m.mode === "anarchy_open" || m.mode === "anarchy_series",
  turf: (m) => m.mode === "turf",
  private: (m) => m.mode === "private",
};

export function buildModeSummary(repo: Repo, accountId: string, group: ModeGroupId, now: Date): ModeSummary {
  const p = repo.getProfile(accountId);
  const s = seasonOf(now);
  const all = repo.allMatches({ accountId }).filter(IN[group]);
  const season = all.filter((m) => m.playedAt >= s.start.toISOString() && m.playedAt < s.end.toISOString());
  const out: ModeSummary = { group, season: winRate(season), matches: all.length };
  if (group === "anarchy") {
    out.rank = p?.udemae ?? null;
    out.rankMax = p?.udemaeMax ?? null;
    // The Open power: SplatNet's list does not carry it, each Open match's details do.
    const open = all.filter((m) => m.mode === "anarchy_open" && m.anarchyPower != null);
    out.power = p?.anarchyPower ?? open[open.length - 1]?.anarchyPower ?? null;
    out.series = p?.series ?? null;
    out.seriesWr = winRate(season.filter((m) => m.mode === "anarchy_series"));
    out.openWr = winRate(season.filter((m) => m.mode === "anarchy_open"));
    const sp = season.filter((m) => m.mode === "anarchy_series" && m.seriesPower != null);
    const last = sp[sp.length - 1];
    out.seriesPower = last
      ? {
        weaponId: last.weaponId,
        weaponName: last.weaponName,
        power: last.seriesPower!,
        best: Math.max(...sp.filter((m) => m.weaponId === last.weaponId).map((m) => m.seriesPower!)),
      }
      : null;
  } else if (group === "turf") {
    out.paintTotal = p?.paintPointTotal ?? null;
    out.share = turfShare(season);
    out.avgPaint = all.length ? Math.round(all.reduce((a, m) => a + m.paint, 0) / all.length) : null;
  }
  // This season, per rule, in this mode.
  out.byRule = (["turf", ...RANKED_RULES] as Rule[]).map((rule) => ({ rule, wr: winRate(season.filter((m) => m.rule === rule)) }))
    .filter((r) => r.wr.n > 0);
  return out;
}
