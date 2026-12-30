// Crowns (1.3.15): SplatNet marks, for each player of each match, the crown the game shows over the heads of the
// X Ranking's top 500. The crown alone does not say the division nor the rank: SPLATS finds the player in the top 500
// lists of both divisions (Tentatek: Americas and Europe; Takoroka: Japan, Asia, Oceania), and counts your results
// against and with crowned players.
import type { RankedRule, XRegion } from "../collect/records.ts";
import type { TeamRow } from "./performance.ts";
import { winRate, type WinRate } from "./stats.ts";

export type CrownRank = { rule: RankedRule; rank: number; power: number | null };

/** One division's top 500 of one season, every rule, by player ("name#tag"). */
export type CrownIndex = {
  region: XRegion;
  seasonId: string;
  seasonName: string;
  start: string | null;
  end: string | null;
  /** When SPLATS read it. */
  at: string;
  /** The season is over: its top 500 no longer changes. */
  final: boolean;
  players: Record<string, [RankedRule, number, number | null][]>;
  /** The key above of each player's own id, which stays when the name changes (1.9.9; missing from older lists). */
  uids?: Record<string, string>;
};

export type CrownInfo = {
  region: XRegion;
  seasonId: string;
  seasonName: string;
  /** Best rank first. */
  ranks: CrownRank[];
  /** Found in the season before the match's, not in the match's own. */
  previous: boolean;
};

/** Former top 500 (1.9.9): the seasons over before the match. No rank: it is no longer theirs. */
export type PastCrown = {
  region: XRegion;
  /** How many past seasons in a top 500, and in a top 10. */
  seasons: number;
  tens: number;
  /** The latest one: in the top 10 when they were in one, else in the top 500. */
  seasonName: string;
  start: string | null;
};

export const crownKey = (name: string, nameId: string | null) => `${name}#${nameId ?? ""}`;

type Season = { region: XRegion; id: string; name: string; start: string | null; end: string | null };
type Entry = { uid?: string | null; rank: number; power: number | null; name: string; nameId: string | null };

export function buildCrownIndex(season: Season, pages: { rule: RankedRule; entries: Entry[] }[], at: Date): CrownIndex {
  const players: CrownIndex["players"] = {}, uids: Record<string, string> = {};
  for (const { rule, entries } of pages) {
    for (const e of entries) {
      if (!e.name) continue;
      const k = (e.uid && uids[e.uid]) || crownKey(e.name, e.nameId);
      if (e.uid) uids[e.uid] = k;
      const list = players[k] ?? (players[k] = []);
      if (!list.some(([r]) => r === rule)) list.push([rule, e.rank, e.power]);
    }
  }
  return {
    region: season.region,
    seasonId: season.id,
    seasonName: season.name,
    start: season.start,
    end: season.end,
    at: at.toISOString(),
    final: season.end != null && Date.parse(season.end) <= at.getTime(),
    players,
    uids,
  };
}

const startOf = (i: CrownIndex) => (i.start ? Date.parse(i.start) : -Infinity);
const endOf = (i: CrownIndex) => (i.end ? Date.parse(i.end) : Infinity);

/** The season a match belongs to, then the one before it: where its crowned players are looked for. */
export function seasonsAround<T extends { start: string | null; end: string | null }>(seasons: T[], playedAt: string): { own: T[]; before: T[] } {
  const t = Date.parse(playedAt);
  const own = seasons.filter((s) => (s.start ? Date.parse(s.start) : -Infinity) <= t && t < (s.end ? Date.parse(s.end) : Infinity));
  const ended = seasons.filter((s) => s.end && Date.parse(s.end) <= t);
  const lastEnd = Math.max(...ended.map((s) => Date.parse(s.end!)));
  return { own, before: ended.filter((s) => Date.parse(s.end!) === lastEnd) };
}

/** By their own id first, by name for the lists read before 1.9.9. */
const ranksOf = (i: CrownIndex, key: string, uid?: string | null) => (uid && i.uids?.[uid] ? i.players[i.uids[uid]] : null) ?? i.players[key];

function hit(indexes: CrownIndex[], key: string, previous: boolean, uid?: string | null): CrownInfo | null {
  let best: CrownInfo | null = null;
  for (const i of indexes) {
    const list = ranksOf(i, key, uid);
    if (!list?.length) continue;
    const ranks = list.map(([rule, rank, power]) => ({ rule, rank, power })).sort((a, b) => a.rank - b.rank);
    if (!best || ranks[0].rank < best.ranks[0].rank) {
      best = { region: i.region, seasonId: i.seasonId, seasonName: i.seasonName, ranks, previous };
    }
  }
  return best;
}

/**
 * Division and ranks of a crowned player at the time of a match, or null when no list SPLATS has holds them.
 * `ownSeason` (1.3.16): for a player the game showed without a crown, only the match's own season counts.
 */
export function findCrown(indexes: CrownIndex[], name: string, nameId: string | null, playedAt: string, opts: { ownSeason?: boolean; uid?: string | null } = {}): CrownInfo | null {
  const key = crownKey(name, nameId);
  const t = Date.parse(playedAt);
  const own = indexes.filter((i) => startOf(i) <= t && t < endOf(i));
  const found = hit(own, key, false, opts.uid);
  if (found || opts.ownSeason) return found;
  const ended = indexes.filter((i) => endOf(i) <= t);
  const lastEnd = Math.max(...ended.map(endOf));
  return hit(ended.filter((i) => endOf(i) === lastEnd), key, true, opts.uid);
}

/** The top 500s a player was in before the season of the match, both divisions; null when none SPLATS has read. */
export function pastCrown(indexes: CrownIndex[], name: string, nameId: string | null, playedAt: string, uid?: string | null): PastCrown | null {
  const key = crownKey(name, nameId), t = Date.parse(playedAt);
  const seen = new Set<number>(), tens = new Set<number>();
  let last: CrownIndex | null = null, lastTen: CrownIndex | null = null;
  for (const i of indexes) {
    if (endOf(i) > t) continue;
    const list = ranksOf(i, key, uid);
    if (!list?.length) continue;
    const season = startOf(i);
    seen.add(season);
    if (!last || startOf(i) > startOf(last)) last = i;
    if (!list.some(([, rank]) => rank <= 10)) continue;
    tens.add(season);
    if (!lastTen || startOf(i) > startOf(lastTen)) lastTen = i;
  }
  const shown = lastTen ?? last;
  return shown && { region: shown.region, seasons: seen.size, tens: tens.size, seasonName: shown.seasonName, start: shown.start };
}

export type CrownBucket = WinRate & { id: string };
export type CrownedPlayer = { id: string; name: string; nameId: string | null; n: number; with: WinRate; against: WinRate; last: string };

/** Your results by the number of crowned players against you and with you (your own crown left out). */
export function crownStats(rows: TeamRow[]) {
  const matches = new Map<string, { outcome: TeamRow["outcome"]; against: number; with: number }>();
  const players = new Map<string, { name: string; nameId: string | null; with: { outcome: TeamRow["outcome"] }[]; against: { outcome: TeamRow["outcome"] }[]; last: string }>();
  for (const r of rows) {
    if (r.outcome !== "win" && r.outcome !== "loss") continue;
    const m = matches.get(r.key) ?? { outcome: r.outcome, against: 0, with: 0 };
    matches.set(r.key, m);
    if (!r.crown || r.isSelf) continue;
    const side = r.team === "mine" ? "with" : "against";
    m[side]++;
    const id = r.uid ?? `n:${r.name}#${r.nameId ?? ""}`; // same ids as the player page
    const p = players.get(id) ?? { name: r.name, nameId: r.nameId, with: [], against: [], last: r.playedAt };
    p[side].push({ outcome: r.outcome });
    if (r.playedAt > p.last) p.last = r.playedAt;
    players.set(id, p);
  }
  const ms = [...matches.values()];
  const bucket = (id: string, pred: (m: (typeof ms)[number]) => boolean): CrownBucket => ({ id, ...winRate(ms.filter(pred)) });
  return {
    matches: ms.length,
    withCrowns: ms.filter((m) => m.against + m.with > 0).length,
    against: [bucket("0", (m) => m.against === 0), bucket("1", (m) => m.against === 1), bucket("2+", (m) => m.against >= 2)],
    with: [bucket("0", (m) => m.with === 0), bucket("1+", (m) => m.with >= 1)],
    players: [...players.entries()]
      .map(([id, p]): CrownedPlayer => ({
        id, name: p.name, nameId: p.nameId, n: p.with.length + p.against.length, with: winRate(p.with), against: winRate(p.against), last: p.last,
      }))
      .sort((a, b) => b.n - a.n || b.last.localeCompare(a.last)),
  };
}
