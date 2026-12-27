// Which match of the history a picture shows (1.9.5): the eight weapons on the strip are nearly a signature. Each place is compared
// with every weapon by the page or by the live reading; here, with every match. How many times each place went down and how long the
// match lasted settle the matches played in a row by the same eight.
import { givePlaces } from "../ui/js/vision/settle.js";

export type Seen = {
  /** For each of the eight places, how much its icon looks like each weapon, 0 to 1; null for a place never seen clearly. */
  like: (Record<string, number> | null)[];
  /** Times each place went down, when the whole match was read. */
  deaths?: number[] | null;
  /** Seconds, when the whole match was read. */
  len?: number | null;
  /** The clock started at three minutes, at five, or it is not known. */
  turf?: boolean | null;
  /** When it may have been played, from the time of the file. */
  at?: number | null;
};
export type Known = { key: string; rule: string; durationSec: number; playedAt: string; players: { ord: number; team: "us" | "them"; weaponId: string; deaths: number | null }[] };
export type Match = { key: string; score: number; swapped: boolean };

/** Likeness from which a place has its weapon: measured on real icons, the right one is at 0.7 or more nearly always, a thin one at 0.57. */
const LOOKS = 0.55;

/** How well the eight places fit the eight players, one side then the other: 0 to 1. */
function fit(seen: Seen, m: Known, swapped: boolean): number {
  let sum = 0, n = 0;
  for (const team of ["us", "them"] as const) {
    const from = (team === "us") !== swapped ? 0 : 4, list = m.players.filter((p) => p.team === team);
    if (list.length > 4) return 0;
    const like = (k: number, p: number) => seen.like[from + k]?.[list[p].weaponId] ?? null;
    const { who } = givePlaces([0, 1, 2, 3].map((k) => seen.deaths?.[from + k] ?? 0), seen.deaths ? list : list.map((p) => ({ ...p, deaths: 0 })), like);
    who.forEach((p, k) => {
      const l = p === null ? null : like(k, p);
      if (l === null) return;
      n++;
      sum += l;
      // Read as often down as SplatNet says, or one off.
      if (seen.deaths && list[p!].deaths !== null) sum -= Math.min(0.5, Math.max(0, Math.abs(seen.deaths[from + k] - list[p!].deaths!) - 1) * 0.12);
    });
  }
  return n >= 5 ? sum / n : 0;
}

/** The matches it may be, the likeliest first, and whether the first one is beyond doubt. */
export function recognise(seen: Seen, matches: Iterable<Known>, most = 5): { found: Match[]; sure: boolean } {
  // A match must have, on one side at least, weapons its icons could be: the rest is not looked at closely.
  const best = seen.like.map((l) => (l ? Math.max(...Object.values(l)) : 0)), clear = best.filter((v) => v >= LOOKS).length, out: Match[] = [];
  if (clear < 5) return { found: [], sure: false };
  for (const m of matches) {
    if (seen.turf !== undefined && seen.turf !== null && (m.rule === "turf") !== seen.turf) continue;
    if (seen.len && Math.abs(seen.len - m.durationSec) > 12) continue;
    const held = new Set(m.players.map((p) => p.weaponId)), could = seen.like.filter((l) => l && Object.entries(l).some(([w, v]) => v >= LOOKS && held.has(w))).length;
    if (could < clear - 1) continue;
    const a = fit(seen, m, false), b = fit(seen, m, true), near = seen.at ? Math.max(0, 0.05 - Math.abs(Date.parse(m.playedAt) - seen.at) / 86_400_000 / 40) : 0;
    const len = seen.len ? Math.max(0, 0.03 - Math.abs(seen.len - m.durationSec) * 0.006) : 0;
    out.push({ key: m.key, score: Math.max(a, b) + near + len, swapped: b > a });
  }
  // As likely as each other: the latest first.
  out.sort((x, y) => y.score - x.score || y.key.localeCompare(x.key));
  const [first, second] = out;
  return { found: out.slice(0, most), sure: !!first && first.score >= 0.68 && (!second || first.score - second.score >= 0.035) };
}
