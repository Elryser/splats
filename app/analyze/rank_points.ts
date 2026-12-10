// Anarchy rank points (1.3.8), CALCULATED, never read: SplatNet gives the rank (S+12) and what each Series or Open
// match earned, but not the total. As s3si.ts does, the total starts from a value you give (or from a promotion
// won, which puts you at the bottom of the new rank), takes each Series' entry cost at its first match and adds
// what SplatNet says it earned. The rank table (ranges, entry costs, promotion ranks) is the one s3si.ts uses.
// Outside a promotion rank, the top of the range moves you to the next rank at once (1.3.10 fix).
// A match whose points SplatNet did not give stops the count there, and a new season (ranks reset) drops it.
import type { MatchRow } from "../types.ts";
import { seasonOf } from "./seasons.ts";

type Rank = { rank: string; lo: number; hi: number; charge: number; promo: boolean };

const RANKS: Rank[] = [
  { rank: "C-", lo: 0, hi: 200, charge: 0, promo: false },
  { rank: "C", lo: 200, hi: 400, charge: 20, promo: false },
  { rank: "C+", lo: 400, hi: 600, charge: 40, promo: true },
  { rank: "B-", lo: 100, hi: 350, charge: 55, promo: false },
  { rank: "B", lo: 350, hi: 600, charge: 70, promo: false },
  { rank: "B+", lo: 600, hi: 850, charge: 85, promo: true },
  { rank: "A-", lo: 200, hi: 500, charge: 110, promo: false },
  { rank: "A", lo: 500, hi: 800, charge: 120, promo: false },
  { rank: "A+", lo: 800, hi: 1100, charge: 130, promo: true },
  { rank: "S", lo: 300, hi: 1000, charge: 170, promo: true },
  ...Array.from({ length: 50 }, (_, i) => ({
    rank: `S+${i}`, lo: 300 + (i % 10) * 350, hi: 300 + (i % 10 + 1) * 350, charge: 180, promo: i % 10 === 9,
  })),
  { rank: "S+50", lo: 0, hi: 9999, charge: 180, promo: false },
];

export const RANK_NAMES = RANKS.map((r) => r.rank);

export function rankRange(rank: string): { lo: number; hi: number; charge: number; promo: boolean } | null {
  const r = RANKS.find((x) => x.rank === rank);
  return r ? { lo: r.lo, hi: r.hi, charge: r.charge, promo: r.promo } : null;
}

const nextRank = (rank: string) => RANKS[RANKS.findIndex((r) => r.rank === rank) + 1]?.rank ?? null;

/** Outside a promotion rank, reaching the top of the range moves you up at once (S+3 → S+4), points kept: the next
 * rank starts where this one ends. SplatNet's rank on a match is the one before it, so the last match cannot say so. */
function climb(rank: string, points: number): string {
  for (let r = rankRange(rank); r && !r.promo && points >= r.hi && nextRank(rank); r = rankRange(rank)) rank = nextRank(rank)!;
  return rank;
}

export type RankStart = { rank: string; points: number; at: string };

export type RankProgress = {
  rank: string;
  points: number;
  lo: number;
  hi: number;
  /** A promotion rank whose top is reached: a promotion series can be played. */
  promoReady: boolean;
  from: "input" | "promotion";
  since: string;
  asOf: string;
  stopped: { reason: "missing"; at: string } | null;
};

export function rankProgress(rows: MatchRow[], start: RankStart | null, now = new Date()): RankProgress | null {
  const season = seasonOf(now);
  const inSeason = (iso: string) => Date.parse(iso) >= season.start.getTime() && Date.parse(iso) < season.end.getTime();
  const ms = rows.filter((r) => (r.mode === "anarchy_series" || r.mode === "anarchy_open") && inSeason(r.playedAt))
    .sort((a, b) => a.playedAt.localeCompare(b.playedAt));
  const closes = (m: MatchRow) => !!m.set && (m.set.wins >= m.set.maxWins || m.set.losses >= m.set.maxLosses);

  // The latest anchor of the season: your value, or a promotion won (the bottom of the rank it reached).
  let anchor: { rank: string; points: number; at: string; from: "input" | "promotion" } | null =
    start && inSeason(start.at) && rankRange(start.rank) ? { ...start, from: "input" } : null;
  for (const m of ms) {
    const e = m.seriesEnd;
    if (m.mode !== "anarchy_series" || !closes(m) || !e || e.state !== "SUCCEEDED" || !e.promo || !e.rankUp) continue;
    const rank = e.rankAfter && rankRange(e.rankAfter) ? e.rankAfter : nextRank(m.anarchyRank ?? "");
    if (rank && (!anchor || m.playedAt >= anchor.at)) anchor = { rank, points: rankRange(rank)!.lo, at: m.playedAt, from: "promotion" };
  }
  if (!anchor) return null;

  let rank = anchor.rank, points = anchor.points, asOf = anchor.at;
  let stopped: RankProgress["stopped"] = null;
  for (const m of ms.filter((x) => x.playedAt > anchor!.at)) {
    if (m.mode === "anarchy_open") {
      if (m.anarchyPointsDelta == null) {
        stopped = { reason: "missing", at: m.playedAt };
        break;
      }
      points += m.anarchyPointsDelta;
      rank = m.anarchyRank && rankRange(m.anarchyRank) ? m.anarchyRank : rank;
    } else if (m.set) {
      if (m.set.wins + m.set.losses === 1) points -= rankRange(rank)!.charge;
      if (closes(m)) {
        const e = m.seriesEnd;
        if (!e || e.state === "INPROGRESS" || e.points == null) {
          stopped = { reason: "missing", at: m.playedAt };
          break;
        }
        if (e.promo && e.rankUp) {
          rank = e.rankAfter && rankRange(e.rankAfter) ? e.rankAfter : nextRank(rank) ?? rank;
          points = rankRange(rank)!.lo;
        } else {
          points += e.points;
          rank = e.rankAfter && rankRange(e.rankAfter) ? e.rankAfter : rank;
        }
      }
    }
    rank = climb(rank, points);
    if (rank === "S+50") points = Math.min(points, 9999);
    asOf = m.playedAt;
  }
  const r = rankRange(rank)!;
  return { rank, points, lo: r.lo, hi: r.hi, promoReady: r.promo && points >= r.hi, from: anchor.from, since: anchor.at, asOf, stopped };
}
