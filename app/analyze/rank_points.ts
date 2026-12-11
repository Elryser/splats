// Anarchy rank points (1.3.8), CALCULATED, never read: SplatNet gives the rank (S+12) and what each Series or Open
// match earned, but not the total. As s3si.ts does, the total starts from a value you give (or from a promotion
// won, which puts you at the bottom of the new rank), takes each Series' entry cost at its first match and adds
// what SplatNet says it earned. The rank table (ranges, entry costs, promotion ranks) is the one s3si.ts uses.
// Outside a promotion rank, the top of the range moves you to the next rank at once (1.3.10 fix).
// A match whose points SplatNet did not give stops the count there.
// A new season resets the rank (1.3.11), and SPLATS applies it itself at the season change (the 1st of December,
// March, June and September, 00:00 UTC): S+10 and up → S+0, S+0 to S+9 → S, below S+ two ranks under the best rank
// reached; everyone restarts at 300 points. The rank SplatNet gives on the new season's first match (the rank before
// that match, so the one after the reset) wins over the rule: it covers the X top players sent to S+0. With an
// earlier season stored, that first match is a starting point by itself, so a value is entered once at most.
// SplatNet's rank on each match also checks the count (1.3.11): one rank above it, the count goes to the bottom of
// that rank (estimated); any other difference stops it until a promotion won or the next reset.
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

const rankIndex = (rank: string | null) => (rank ? RANKS.findIndex((r) => r.rank === rank) : -1);
const nextRank = (rank: string) => RANKS[rankIndex(rank) + 1]?.rank ?? null;

/** Points everyone restarts from at a new season, whatever the rank. */
export const RESET_POINTS = 300;

/** The rank after a season reset: from the rank you end on if it is an S+ one, else from the best rank reached. */
export function resetRank(rank: string, best: string): string {
  const i = rankIndex(rank), b = Math.max(i, rankIndex(best)), s0 = rankIndex("S+0"), s10 = rankIndex("S+10");
  if (i >= s10) return "S+0";
  if (i >= s0 || b >= s0) return "S";
  return RANKS[Math.max(0, b - 2)].rank;
}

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
  /** Where the count starts: your value, a promotion won, or a season reset (the start of a season). */
  from: "input" | "promotion" | "reset";
  since: string;
  asOf: string;
  /** The count waits: a match without its points, SplatNet showing a rank it cannot be at (`seen`), battles missed
   * between two syncs, or a rank reset done in the game (SplatNet's rank lower than on the match before). */
  stopped: { reason: "missing" | "mismatch" | "gap" | "manual"; at: string; seen: string | null } | null;
  /** SplatNet moved you up a rank the count had not reached: it went to the bottom of that rank, a few points off. */
  estimated: { at: string; rank: string } | null;
  /** The count after each match of the current season, with its starting point and reset (the points curve). */
  trail?: { at: string; points: number; rank: string }[];
};

type Anchor = { rank: string; points: number; at: string; from: RankProgress["from"] };

/** Anarchy battles missed between two syncs (SplatNet keeps only the latest): between `from` and `to`, the latest
 * one stored before and the oldest one fetched after. Recorded by the sync. */
export type AnarchyGap = { from: string; to: string };

/** The gaps a sync recorded (meta `anarchyGaps:<account>`), or none. */
export function readGaps(v: string | null): AnarchyGap[] {
  try {
    const a = JSON.parse(v ?? "[]");
    return Array.isArray(a) ? a.filter((g) => typeof g?.from === "string" && typeof g?.to === "string") : [];
  } catch {
    return [];
  }
}

/** A rank a season reset can give (S+0 at most). Higher on a season's first stored match: earlier ones were missed. */
const afterReset = (rank: string | null): rank is string => !!rank && rankRange(rank) !== null && rankIndex(rank) <= rankIndex("S+0");

const seasonId = (iso: string) => seasonOf(new Date(iso)).id;
/** The match that ends its set (Series: 5 wins or 3 losses; promotion: 3 and 3). */
const closes = (m: MatchRow) => !!m.set && (m.set.wins >= m.set.maxWins || m.set.losses >= m.set.maxLosses);
const later = (a: string, b: string) => Date.parse(a) >= Date.parse(b);

export function rankProgress(rows: MatchRow[], start: RankStart | null, now = new Date(), gaps: AnarchyGap[] = []): RankProgress | null {
  const ms = rows.filter((r) => r.mode === "anarchy_series" || r.mode === "anarchy_open")
    .sort((a, b) => a.playedAt.localeCompare(b.playedAt));
  /** Battles were missed after `a` and up to `b`. */
  const missedBetween = (a: string, b: string) => gaps.some((g) => Date.parse(g.to) > Date.parse(a) && Date.parse(g.from) < Date.parse(b));

  // The latest starting point: your value, a promotion won (the bottom of the rank it reached) or, with an earlier
  // season stored, the start of a season (the rank SplatNet gives on its first match, 300 points).
  let anchor: Anchor | null = start && rankRange(start.rank) ? { ...start, from: "input" } : null;
  const take = (a: Anchor) => {
    if (!anchor || later(a.at, anchor.at)) anchor = a;
  };
  for (const [i, m] of ms.entries()) {
    const e = m.seriesEnd;
    if (m.mode === "anarchy_series" && closes(m) && e && e.state === "SUCCEEDED" && e.promo && e.rankUp) {
      const rank = e.rankAfter && rankRange(e.rankAfter) ? e.rankAfter : nextRank(m.anarchyRank ?? "");
      if (rank) take({ rank, points: rankRange(rank)!.lo, at: m.playedAt, from: "promotion" });
    }
    if (
      i > 0 && seasonId(m.playedAt) !== seasonId(ms[i - 1].playedAt) && afterReset(m.anarchyRank) &&
      !missedBetween(ms[i - 1].playedAt, m.playedAt)
    ) {
      take({ rank: m.anarchyRank, points: RESET_POINTS, at: seasonOf(new Date(m.playedAt)).start.toISOString(), from: "reset" });
    }
  }
  if (!anchor) return null;
  const from: Anchor = anchor;

  let rank = from.rank, points = from.points, asOf = from.at, since = from.at, kind = from.from;
  let season = seasonOf(new Date(from.at));
  const trail: NonNullable<RankProgress["trail"]> = [{ at: from.at, points, rank }];
  // The best rank reached up to now, for a reset below S+ (the ranks SplatNet showed, and the counted one).
  let best = rank;
  const see = (r: string | null) => {
    if (r && rankIndex(r) > rankIndex(best)) best = r;
  };
  for (const m of ms) if (!later(m.playedAt, from.at)) see(m.anarchyRank);
  // Every season change between the last one counted and `iso` resets the rank, at 300 points.
  const resetUpTo = (iso: string) => {
    while (Date.parse(iso) >= season.end.getTime()) {
      season = seasonOf(season.end);
      rank = resetRank(rank, best);
      points = RESET_POINTS;
      estimated = null;
      asOf = since = season.start.toISOString();
      kind = "reset";
      trail.push({ at: asOf, points, rank });
    }
  };

  // A match without its points, or a rank on SplatNet the count cannot explain, stops the count: the values stay
  // as they were before it, while the rank keeps following SplatNet, until a promotion won (a later starting point)
  // or the next season's reset (300 points) starts it again.
  let stopped: RankProgress["stopped"] = null;
  let estimated: RankProgress["estimated"] = null;
  type Held = { rank: string; points: number; asOf: string; estimated: RankProgress["estimated"] };
  let held: Held | null = null;
  const stop = (m: MatchRow, reason: NonNullable<RankProgress["stopped"]>["reason"] = "missing", seen: string | null = null) => {
    stopped = { reason, at: m.playedAt, seen };
    held = { rank, points, asOf, estimated };
  };
  // SplatNet's rank checks the count. One rank above it, with no promotion series between, is a move up the count
  // had not reached (it was a little low): it goes to the bottom of that rank, estimated. Any other difference
  // (several ranks above, or below) means missed matches or a wrong value: it stops and says so.
  const sync = (seen: string | null, m: MatchRow) => {
    if (!seen || !rankRange(seen) || seen === rank) return true;
    if (rankIndex(seen) === rankIndex(rank) + 1 && !rankRange(rank)!.promo) {
      rank = seen;
      const lo = rankRange(seen)!.lo;
      if (points < lo) {
        points = lo;
        estimated = { at: m.playedAt, rank: seen };
      }
      return true;
    }
    stop(m, "mismatch", seen);
    return false;
  };
  // SplatNet's rank on the match before, in the same season: ranks never go down there, except by a rank reset
  // done in the game (once a season), whose points SplatNet does not give.
  let lastSeen: string | null = null;
  for (const m of ms) {
    if (!later(m.playedAt, from.at) && seasonId(m.playedAt) === season.id && m.anarchyRank && rankRange(m.anarchyRank)) {
      lastSeen = m.anarchyRank;
    }
  }
  let prevAt = from.at;
  for (const m of ms.filter((x) => Date.parse(x.playedAt) > Date.parse(from.at))) {
    if (Date.parse(m.playedAt) >= season.end.getTime()) {
      resetUpTo(m.playedAt);
      stopped = held = null;
      lastSeen = null;
      // SplatNet's rank on the season's first match is the one after the reset; above S+0, matches were missed.
      if (afterReset(m.anarchyRank)) rank = m.anarchyRank;
      else if (m.anarchyRank && rankRange(m.anarchyRank)) stop(m, "mismatch", m.anarchyRank);
    }
    see(m.anarchyRank);
    const seen = m.anarchyRank && rankRange(m.anarchyRank) ? m.anarchyRank : null;
    if (!held && missedBetween(prevAt, m.playedAt)) stop(m, "gap");
    if (!held && seen && lastSeen && rankIndex(seen) < rankIndex(lastSeen)) stop(m, "manual", seen);
    if (!held) sync(m.anarchyRank, m);
    prevAt = m.playedAt;
    if (seen) lastSeen = seen;
    if (held) {
      rank = m.seriesEnd?.rankAfter && rankRange(m.seriesEnd.rankAfter) ? m.seriesEnd.rankAfter
        : m.anarchyRank && rankRange(m.anarchyRank) ? m.anarchyRank : rank;
      see(rank);
      continue;
    }
    if (m.mode === "anarchy_open") {
      if (m.anarchyPointsDelta == null) {
        stop(m);
        continue;
      }
      points += m.anarchyPointsDelta;
    } else if (m.set) {
      if (m.set.wins + m.set.losses === 1) points -= rankRange(rank)!.charge;
      if (closes(m)) {
        const e = m.seriesEnd;
        if (!e || e.state === "INPROGRESS" || e.points == null) {
          stop(m);
          continue;
        }
        if (e.promo && e.rankUp) {
          rank = e.rankAfter && rankRange(e.rankAfter) ? e.rankAfter : nextRank(rank) ?? rank;
          points = rankRange(rank)!.lo;
          estimated = null;
        } else {
          points += e.points;
          if (!sync(e.rankAfter, m)) continue;
        }
      }
    }
    rank = climb(rank, points);
    see(rank);
    if (rank === "S+50") points = Math.min(points, 9999);
    asOf = m.playedAt;
    trail.push({ at: asOf, points, rank });
  }
  // A season that started since the last match: its reset applies before you play in it.
  if (now.getTime() >= season.end.getTime()) {
    resetUpTo(now.toISOString());
    stopped = held = null;
  }
  const out: Held = held ?? { rank, points, asOf, estimated };
  const r = rankRange(out.rank)!;
  const thisSeason = seasonOf(now).id;
  return {
    ...out, lo: r.lo, hi: r.hi, promoReady: r.promo && out.points >= r.hi, from: kind, since, stopped,
    trail: trail.filter((e) => seasonId(e.at) === thisSeason),
  };
}

/** How many Series won, or Open wins, the rest of the rank takes (1.3.11). `target` is the next rank, or null on a
 * promotion rank (its top lets you play the promotion series). */
export type RankProjection = { target: string | null; series: number | null; open: number | null; seriesNet: number | null; openWin: number | null };

/** From your latest 10 Series won (what SplatNet says they earned, minus the entry cost) and latest 30 Open wins;
 * none with fewer than 3 Series and 5 Open wins, while the count waits, or once the promotion can be played. */
export function rankProjection(rows: MatchRow[], p: RankProgress | null): RankProjection | null {
  if (!p || p.stopped || p.promoReady || p.rank === "S+50") return null;
  const left = p.hi - p.points;
  const r = rankRange(p.rank);
  if (!r || left <= 0) return null;
  const latest = (a: MatchRow, b: MatchRow) => b.playedAt.localeCompare(a.playedAt);
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const won = rows.filter((m) =>
    m.mode === "anarchy_series" && closes(m) && m.seriesEnd?.state === "SUCCEEDED" && !m.seriesEnd.promo && m.seriesEnd.points != null
  ).sort(latest).slice(0, 10).map((m) => m.seriesEnd!.points!);
  const openWins = rows.filter((m) => m.mode === "anarchy_open" && m.outcome === "win" && (m.anarchyPointsDelta ?? 0) > 0)
    .sort(latest).slice(0, 30).map((m) => m.anarchyPointsDelta!);
  const seriesNet = won.length >= 3 ? Math.round(avg(won) - r.charge) : null;
  const openWin = openWins.length >= 5 ? Math.round(avg(openWins)) : null;
  const series = seriesNet !== null && seriesNet > 0 ? Math.ceil(left / seriesNet) : null;
  const open = openWin !== null ? Math.ceil(left / openWin) : null;
  if (series === null && open === null) return null;
  return { target: r.promo ? null : nextRank(p.rank), series, open, seriesNet, openWin };
}

/** Net Anarchy points over some matches, a session's (1.3.11): each Open match's points, each Series' entry cost at
 * its first match and SplatNet's points at its end. Promotion series stay out (they reset the points). `complete`
 * is false when a match lacks what the total needs. Null without Anarchy matches. */
export function anarchyPointsOf(ms: MatchRow[]): { net: number; complete: boolean } | null {
  const a = ms.filter((m) => m.mode === "anarchy_series" || m.mode === "anarchy_open");
  if (!a.length) return null;
  let net = 0, complete = true;
  for (const m of a) {
    if (m.mode === "anarchy_open") {
      if (m.anarchyPointsDelta == null) complete = false;
      else net += m.anarchyPointsDelta;
      continue;
    }
    if (!m.set || m.set.placement || m.set.maxWins !== 5 || m.seriesEnd?.promo) continue;
    if (m.set.wins + m.set.losses === 1) {
      const r = m.anarchyRank ? rankRange(m.anarchyRank) : null;
      if (r) net -= r.charge;
      else complete = false;
    }
    if (closes(m)) {
      const e = m.seriesEnd;
      if (!e || e.state === "INPROGRESS" || e.points == null) complete = false;
      else net += e.points;
    }
  }
  return { net, complete };
}

export type GoalPlan = {
  rank: string;
  /** Points still to gain, ranks with a promotion series counted up to their top. */
  points: number;
  promotions: number;
  /** Series to win (promotion series included), from what yours earn; null without enough history. */
  series: number | null;
  open: number | null;
  /** Days left in the season, and Series to win per day. */
  days: number;
  perDay: number | null;
};

/** The way to a rank goal this season (1.3.11), or null when it is reached, unknown or the count waits. */
export function goalPlan(p: RankProgress | null, pr: RankProjection | null, goal: string, now: Date): GoalPlan | null {
  if (!p || p.stopped) return null;
  const gi = rankIndex(goal);
  if (gi < 0 || gi <= rankIndex(p.rank)) return null;
  let rank = p.rank, points = p.points, total = 0, promotions = 0;
  while (rankIndex(rank) < gi) {
    const r = rankRange(rank)!, next = nextRank(rank)!;
    total += Math.max(0, r.hi - points);
    if (r.promo) {
      promotions++;
      points = rankRange(next)!.lo;
    } else points = r.hi;
    rank = next;
  }
  const days = Math.max(1, Math.ceil((seasonOf(now).end.getTime() - now.getTime()) / 86_400_000));
  const series = pr?.seriesNet && pr.seriesNet > 0 ? Math.ceil(total / pr.seriesNet) + promotions : null;
  const open = pr?.openWin ? Math.ceil(total / pr.openWin) : null;
  return { rank: goal, points: total, promotions, series, open, days, perDay: series === null ? null : Math.round((series / days) * 10) / 10 };
}
