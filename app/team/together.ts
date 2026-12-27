// Who goes with whom (1.9.4): the team with a player and without them, over the same weeks, and what each pair wins together. Counts of
// the scrims; what is not sure is said to be early, and nothing of it leaves the PC.
import { LONG_RANGE, type WeaponInfo } from "../analyze/composition.ts";
import type { TeamRow } from "../analyze/performance.ts";
import { meanGap } from "../analyze/trials.ts";
import { weaponNumber } from "../analyze/weapon_class.ts";
import { buildSets, playerId } from "./sets.ts";

type Tally = { wins: number; losses: number; n: number };
export type Side = { sets: Tally; maps: Tally };
type Stat = { id: "maps" | "deaths" | "specials"; a: number | null; b: number | null; better: "with" | "without" | null; sure: boolean };
export type WithWithout = { with: Side; without: Side; stats: Stat[]; lean: "with" | "without" | "even" | null; needed: number };

const DAY = 86400_000, BACK_DAYS = 60, ENOUGH = 15, LEAN = 0.05;
const byKey = (rows: TeamRow[]) => {
  const m = new Map<string, TeamRow[]>();
  for (const r of rows) if (r.team === "mine") m.set(r.key, [...m.get(r.key) ?? [], r]);
  return m;
};
const tally = (l: { outcome?: string; result?: string }[]): Tally => {
  const wins = l.filter((x) => (x.outcome ?? x.result) === "win").length, losses = l.filter((x) => (x.outcome ?? x.result) === "loss").length;
  return { wins, losses, n: wins + losses };
};

/** `rows`: the team's scrims. Without them: what the team played from two months before their first map. */
export function withWithout(rows: TeamRow[], id: string): WithWithout | null {
  const first = rows.find((r) => r.team === "mine" && playerId(r) === id);
  if (!first) return null;
  const from = new Date(Date.parse(first.playedAt) - BACK_DAYS * DAY).toISOString(), near = rows.filter((r) => r.playedAt >= from), maps = [...byKey(near).values()].filter((l) => l[0].outcome !== "excluded");
  const has = (l: TeamRow[]) => l.some((r) => playerId(r) === id), a = maps.filter(has), b = maps.filter((l) => !has(l)), there = new Set(a.map((l) => l[0].key));
  const sets = buildSets(near).map((s) => ({ result: s.result, share: s.matches.filter((m) => there.has(m.key)).length / s.matches.length }));
  const side = (l: TeamRow[][], s: { result: string }[]): Side => ({ sets: tally(s), maps: tally(l.map((x) => x[0])) });
  const sum = (l: TeamRow[], k: "deaths" | "specials") => l.reduce((t, r) => t + (r[k] ?? 0), 0);
  const stat = (k: Stat["id"], f: (l: TeamRow[]) => number, more: boolean): Stat => {
    const g = meanGap(a.map(f), b.map(f)), r = (x: number | null) => (x == null ? null : Math.round(x * 100) / 100), x = r(g.a), y = r(g.b);
    return { id: k, a: x, b: y, better: x == null || y == null || x === y ? null : (x > y) === more ? "with" : "without", sure: g.sure };
  };
  const stats = [stat("maps", (l) => (l[0].outcome === "win" ? 1 : 0), true), stat("deaths", (l) => sum(l, "deaths"), false), stat("specials", (l) => sum(l, "specials"), true)];
  const gap = stats[0].a != null && stats[0].b != null ? stats[0].a - stats[0].b : null;
  return {
    with: side(a, sets.filter((s) => s.share >= 0.5)), without: side(b, sets.filter((s) => !s.share)), stats,
    lean: gap == null ? null : gap >= LEAN ? "with" : gap <= -LEAN ? "without" : "even",
    needed: Math.max(0, ENOUGH - Math.min(a.length, b.length)),
  };
}

export type PairPlayer = { id: string; name: string; isSelf: boolean; n: number };
export type Pair = { a: string; b: string; wins: number; n: number; rate: number | null; bothLong: boolean };
const SHOWN = 8, PAIR_MIN = 15, STANDS_OUT = 0.08;

/** Every pair of the team, me included; `only`: the players of the team. The best and the worst when they stand out from the team. */
export function pairs(rows: TeamRow[], info: WeaponInfo, only?: string[]): { players: PairPlayer[]; cells: Pair[]; best: Pair | null; worst: Pair | null } {
  const maps = [...byKey(rows).values()].filter((l) => l[0].outcome === "win" || l[0].outcome === "loss"), seen = new Map<string, PairPlayer>();
  for (const l of maps) {
    for (const r of l) {
      const id = playerId(r), e = seen.get(id);
      if (r.isSelf || !only || only.includes(id)) seen.set(id, { id, name: r.name, isSelf: r.isSelf, n: (e?.n ?? 0) + 1 });
    }
  }
  const players = [...seen.values()].sort((a, b) => Number(b.isSelf) - Number(a.isSelf) || b.n - a.n || a.name.localeCompare(b.name)).slice(0, SHOWN);
  const long = (r: TeamRow) => (info.get(weaponNumber(r.weaponId) ?? -1)?.range ?? 0) >= LONG_RANGE;
  const cells = players.flatMap((a, i) => players.slice(i + 1).map((b): Pair => {
    const both = maps.map((l) => [l.find((r) => playerId(r) === a.id), l.find((r) => playerId(r) === b.id)]).filter((x): x is [TeamRow, TeamRow] => !!x[0] && !!x[1]), wins = both.filter(([x]) => x.outcome === "win").length;
    return { a: a.id, b: b.id, wins, n: both.length, rate: both.length ? wins / both.length : null, bothLong: both.length > 0 && both.filter(([x, y]) => long(x) && long(y)).length * 2 > both.length };
  }));
  const team = maps.length ? maps.filter((l) => l[0].outcome === "win").length / maps.length : 0, played = new Map(players.map((p) => [p.id, p.n]));
  // With someone who plays every map (me, first of all), a pair only says the other's own record: at the same rate, it comes last.
  const always = (c: Pair) => played.get(c.a)! + played.get(c.b)!;
  const first = (sign: 1 | -1) => cells.filter((c) => c.n >= PAIR_MIN && sign * (c.rate! - team) >= STANDS_OUT).sort((a, b) => sign * (b.rate! - a.rate!) || always(a) - always(b) || b.n - a.n)[0] ?? null;
  return { players, cells, best: first(1), worst: first(-1) };
}
