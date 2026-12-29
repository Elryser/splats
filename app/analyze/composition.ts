// Team composition (1.3.8): win % by a few descriptors of each side, never by exact weapon lineups (too many, all
// noise). Ranges and families come from the game's own weapon table (datamine, refreshed with each patch):
// long range is 20 and over, short range 12 and under. "Paints a lot" is measured in your own matches: the top
// third of weapons by paint per minute, among those seen 20 times or more. Exempted losses, incomplete sides and
// Tricolor are left out. Under the threshold a bucket says so instead of giving a rate.
import type { TeamRow } from "./performance.ts";
import { winRate, type WinRate } from "./stats.ts";
import { weaponNumber } from "./weapon_class.ts";
import { put } from "./group.ts";

export const LONG_RANGE = 20;
export const SHORT_RANGE = 12;
const AVG_GAP = 1.5;
const PAINT_MIN_SEEN = 20;

/** `sub`, `special`: the numbers of the kit in the game (1.9.6), once its tables were read again. */
export type WeaponInfo = Map<number, { range: number; family: string; sub?: number; special?: number }>;
export type Profile = { long: number; short: number; charger: boolean; avg: number; paint: number };
type Bucket = { label: string; wr: WinRate; enough: boolean };

export function profileOf(weaponIds: string[], info: WeaponInfo, heavy: Set<number>): Profile | null {
  const ws = weaponIds.map((w) => {
    const n = weaponNumber(w);
    return n == null ? null : { n, ...info.get(n) };
  });
  if (ws.some((w) => !w || w.range == null)) return null;
  const list = ws as { n: number; range: number; family: string }[];
  return {
    long: list.filter((w) => w.range >= LONG_RANGE).length,
    short: list.filter((w) => w.range <= SHORT_RANGE).length,
    charger: list.some((w) => w.family === "Charger"),
    avg: list.reduce((a, w) => a + w.range, 0) / list.length,
    paint: list.filter((w) => heavy.has(w.n)).length,
  };
}

export function paintHeavy(rows: TeamRow[]): Set<number> {
  const by = new Map<number, { paint: number; min: number; n: number }>();
  for (const r of rows) {
    const n = weaponNumber(r.weaponId);
    if (n == null || !r.durationSec) continue;
    const e = by.get(n) ?? { paint: 0, min: 0, n: 0 };
    e.paint += r.paint;
    e.min += r.durationSec / 60;
    e.n++;
    by.set(n, e);
  }
  const seen = [...by].filter(([, e]) => e.n >= PAINT_MIN_SEEN).sort((a, b) => b[1].paint / b[1].min - a[1].paint / a[1].min);
  return new Set(seen.slice(0, Math.ceil(seen.length / 3)).map(([n]) => n));
}

type Game = { key: string; outcome: TeamRow["outcome"]; mine: Profile; theirs: Profile; specialsMine: Set<string>; specialsTheirs: Set<string> };

/** The matches both sides of which have a profile, with your outcome. */
export function gamesOf(rows: TeamRow[], info: WeaponInfo, heavy: Set<number>): Game[] {
  const byKey = new Map<string, TeamRow[]>();
  for (const r of rows) put(byKey, r.key, r);
  const out: Game[] = [];
  for (const [key, ps] of byKey) {
    const mine = ps.filter((p) => p.team === "mine"), theirs = ps.filter((p) => p.team === "other1");
    if (ps[0].rule === "tricolor" || ps[0].outcome === "excluded" || mine.length !== 4 || theirs.length !== 4) continue;
    const pm = profileOf(mine.map((p) => p.weaponId), info, heavy), pt = profileOf(theirs.map((p) => p.weaponId), info, heavy);
    if (!pm || !pt) continue;
    const ids = (side: TeamRow[]) => new Set(side.map((p) => p.specialId).filter((x): x is string => !!x));
    out.push({ key, outcome: (mine.find((p) => p.isSelf) ?? mine[0]).outcome, mine: pm, theirs: pt, specialsMine: ids(mine), specialsTheirs: ids(theirs) });
  }
  return out;
}

export function compositions(rows: TeamRow[], info: WeaponInfo, heavy: Set<number>, min: number) {
  const games = gamesOf(rows, info, heavy);
  const bucket = (label: string, keep: (g: Game) => boolean): Bucket => {
    const wr = winRate(games.filter(keep));
    return { label, wr, enough: wr.n >= min };
  };
  const counts = (pick: (g: Game) => number) =>
    [bucket("0", (g) => pick(g) === 0), bucket("1", (g) => pick(g) === 1), bucket("2+", (g) => pick(g) >= 2)];
  const names = new Map<string, string>();
  for (const r of rows) if (r.specialId) names.set(r.specialId, r.specialName ?? "");
  const specials = [...names].map(([specialId, specialName]) => {
    const mine = winRate(games.filter((g) => g.specialsMine.has(specialId)));
    const theirs = winRate(games.filter((g) => g.specialsTheirs.has(specialId)));
    return { specialId, specialName, mine, theirs, enoughMine: mine.n >= min, enoughTheirs: theirs.n >= min };
  }).filter((s) => s.mine.n + s.theirs.n > 0).sort((a, b) => b.mine.n + b.theirs.n - (a.mine.n + a.theirs.n));
  return {
    n: games.length,
    min,
    long: {
      mine: counts((g) => g.mine.long),
      theirs: counts((g) => g.theirs.long),
      gap: [bucket("less", (g) => g.mine.long < g.theirs.long), bucket("even", (g) => g.mine.long === g.theirs.long), bucket("more", (g) => g.mine.long > g.theirs.long)],
    },
    short: { mine: counts((g) => g.mine.short), theirs: counts((g) => g.theirs.short) },
    charger: {
      mine: [bucket("no", (g) => !g.mine.charger), bucket("yes", (g) => g.mine.charger)],
      theirs: [bucket("no", (g) => !g.theirs.charger), bucket("yes", (g) => g.theirs.charger)],
    },
    avgRange: [
      bucket("shorter", (g) => g.mine.avg - g.theirs.avg <= -AVG_GAP),
      bucket("even", (g) => Math.abs(g.mine.avg - g.theirs.avg) < AVG_GAP),
      bucket("longer", (g) => g.mine.avg - g.theirs.avg >= AVG_GAP),
    ],
    paint: {
      mine: [bucket("0-1", (g) => g.mine.paint <= 1), bucket("2+", (g) => g.mine.paint >= 2)],
      theirs: [bucket("0-1", (g) => g.theirs.paint <= 1), bucket("2+", (g) => g.theirs.paint >= 2)],
    },
    specials,
  };
}

/**
 * Scrims (1.3.8): your side's profile (long, short, charger) by map and mode, with the results of the matches
 * played that way. A profile, not a lineup: whoever held which weapon.
 */
export function profilesByMap(
  rows: TeamRow[],
  stages: Map<string, { stageId: string; stageName: string }>,
  info: WeaponInfo,
  heavy: Set<number>,
  min: number,
) {
  const rules = new Map<string, TeamRow["rule"]>();
  for (const r of rows) rules.set(r.key, r.rule);
  const groups = new Map<string, { stageId: string; stageName: string; rule: TeamRow["rule"]; long: number; short: number; charger: boolean; games: Game[] }>();
  for (const g of gamesOf(rows, info, heavy)) {
    const st = stages.get(g.key);
    if (!st) continue;
    const rule = rules.get(g.key)!;
    const id = `${st.stageId}|${rule}|${g.mine.long}|${g.mine.short}|${g.mine.charger}`;
    const e = groups.get(id) ?? { ...st, rule, long: g.mine.long, short: g.mine.short, charger: g.mine.charger, games: [] };
    e.games.push(g);
    groups.set(id, e);
  }
  return [...groups.values()].map(({ games, ...e }) => {
    const wr = winRate(games);
    return { ...e, wr, enough: wr.n >= min };
  }).sort((a, b) => b.wr.n - a.wr.n || a.stageName.localeCompare(b.stageName));
}
