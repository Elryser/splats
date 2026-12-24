// Where Anarchy points come from (1.3.11): net points per rule and per weapon this season, promotion attempts and
// past seasons. A Series counts once: SplatNet's points at its end minus its entry cost, on the rule and weapon it
// was most played with; a promotion series earns no points and stays out. An Open match counts its own points.
import type { MatchRow, Rule } from "../types.ts";
import { anarchySeries, type AnarchySeries } from "./anarchy_series.ts";
import { rankRange, RANK_NAMES } from "./rank_points.ts";
import { seasonById, seasonOf } from "./seasons.ts";
import { put } from "./group.ts";

export type PointsLine = { id: string; name: string; series: { n: number; net: number }; open: { n: number; net: number } };

const anarchy = (m: MatchRow) => m.mode === "anarchy_series" || m.mode === "anarchy_open";
const rankIdx = (r: string | null) => (r ? RANK_NAMES.indexOf(r) : -1);

/** The most frequent value among the Series' matches (the first one on a tie). */
function most(ms: MatchRow[], f: (m: MatchRow) => string): MatchRow {
  const n = new Map<string, number>();
  for (const m of ms) n.set(f(m), (n.get(f(m)) ?? 0) + 1);
  return ms.reduce((best, m) => ((n.get(f(m)) ?? 0) > (n.get(f(best)) ?? 0) ? m : best), ms[0]);
}

/** A Series' net points (SplatNet's points minus the entry cost of the rank it was played at), or null. */
function seriesNet(s: AnarchySeries): number | null {
  if (s.won === null || s.promo || s.points == null) return null;
  const r = s.rankBefore ? rankRange(s.rankBefore) : null;
  return r ? s.points - r.charge : null;
}

/** The Series that ended, with their matches and net points. */
function endedSeries(rows: MatchRow[]) {
  const byKey = new Map(rows.map((m) => [m.key, m]));
  return anarchySeries(rows).items.flatMap((s) => {
    const net = seriesNet(s);
    const ms = s.keys.map((k) => byKey.get(k)!).filter(Boolean);
    return net === null || !ms.length ? [] : [{ s, net, ms }];
  });
}

/** Net points per rule or per weapon in the season of `now`, best first. */
export function pointsBy(rows: MatchRow[], by: "rule" | "weapon", now: Date): PointsLine[] {
  const season = seasonOf(now).id;
  const mine = rows.filter((m) => anarchy(m) && seasonOf(new Date(m.playedAt)).id === season);
  const id = (m: MatchRow) => (by === "rule" ? m.rule : m.weaponId);
  const out = new Map<string, PointsLine>();
  const line = (m: MatchRow) => {
    const k = id(m);
    if (!out.has(k)) out.set(k, { id: k, name: by === "rule" ? m.rule : m.weaponName, series: { n: 0, net: 0 }, open: { n: 0, net: 0 } });
    return out.get(k)!;
  };
  for (const { net, ms } of endedSeries(mine)) {
    const l = line(most(ms, id));
    l.series.n++;
    l.series.net += net;
  }
  for (const m of mine) {
    if (m.mode !== "anarchy_open" || m.anarchyPointsDelta == null) continue;
    const l = line(m);
    l.open.n++;
    l.open.net += m.anarchyPointsDelta;
  }
  return [...out.values()].sort((a, b) => b.series.net + b.open.net - (a.series.net + a.open.net));
}

export type Promotion = { season: string; from: string; to: string; tries: number; won: boolean; last: string };

/** Promotion series per season and rank, the latest attempt first. */
export function promotions(rows: MatchRow[]): Promotion[] {
  const out = new Map<string, Promotion>();
  for (const s of anarchySeries(rows).items) {
    if (!s.promo || s.won === null || !s.rankBefore) continue;
    const season = seasonOf(new Date(s.end)).id;
    const k = `${season}|${s.rankBefore}`;
    const next = RANK_NAMES[rankIdx(s.rankBefore) + 1] ?? s.rankBefore;
    const p = out.get(k) ?? { season, from: s.rankBefore, to: next, tries: 0, won: false, last: s.end };
    p.tries++;
    if (s.won) {
      p.won = true;
      if (s.rankAfter) p.to = s.rankAfter;
    }
    if (s.end > p.last) p.last = s.end;
    out.set(k, p);
  }
  return [...out.values()].sort((a, b) => b.last.localeCompare(a.last));
}

export type SeasonSummary = {
  id: string;
  name: string;
  year: number;
  rankMax: string | null;
  net: number;
  seriesWon: number;
  seriesTotal: number;
  matches: number;
  bestRule: { rule: Rule; net: number } | null;
};

/** Past seasons with Anarchy matches, newest first: best rank seen, net points, Series won, best rule by net points. */
export function seasonSummaries(rows: MatchRow[], now: Date): SeasonSummary[] {
  const current = seasonOf(now).id;
  const bySeason = new Map<string, MatchRow[]>();
  for (const m of rows) {
    if (!anarchy(m)) continue;
    const id = seasonOf(new Date(m.playedAt)).id;
    if (id === current) continue;
    put(bySeason, id, m);
  }
  const out: SeasonSummary[] = [];
  for (const [id, ms] of bySeason) {
    const s = seasonOf(new Date(ms[0].playedAt));
    const ranks = ms.flatMap((m) => [m.anarchyRank, m.seriesEnd?.rankAfter ?? null]).filter((r): r is string => rankIdx(r) >= 0);
    const rankMax = ranks.reduce<string | null>((a, r) => (rankIdx(r) > rankIdx(a) ? r : a), null);
    const ended = anarchySeries(ms).items.filter((x) => x.won !== null && !x.promo);
    const rules = pointsBy(ms, "rule", new Date(ms[0].playedAt));
    const net = rules.reduce((a, l) => a + l.series.net + l.open.net, 0);
    const best = rules[0];
    out.push({
      id, name: s.name, year: s.year, rankMax, net,
      seriesWon: ended.filter((x) => x.won).length, seriesTotal: ended.length, matches: ms.length,
      bestRule: best ? { rule: best.id as Rule, net: best.series.net + best.open.net } : null,
    });
  }
  const start = (id: string) => seasonById(id)?.start.getTime() ?? 0;
  return out.sort((a, b) => start(b.id) - start(a.id));
}
