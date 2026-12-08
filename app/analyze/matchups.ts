// Win % by enemy and ally weapon, by backline count, and recurring opponents.
import { winRate, type WinRate } from "./stats.ts";
import { byMatch, type TeamRow } from "./performance.ts";
import { isAnchor, isBackline } from "./weapon_class.ts";
import type { Outcome } from "../types.ts";

type Entry = { weaponId: string; weaponName: string; n: number; wr: WinRate };

function tally(list: { weaponId: string; weaponName: string; outcome: Outcome }[][]): Entry[] {
  const m = new Map<string, { name: string; outcomes: { outcome: Outcome }[] }>();
  for (const perMatch of list) {
    const seen = new Set<string>();
    for (const r of perMatch) {
      if (seen.has(r.weaponId)) continue; // once per match per side
      seen.add(r.weaponId);
      const e = m.get(r.weaponId) ?? { name: r.weaponName, outcomes: [] };
      e.outcomes.push({ outcome: r.outcome });
      m.set(r.weaponId, e);
    }
  }
  return [...m].map(([weaponId, e]) => {
    const wr = winRate(e.outcomes);
    return { weaponId, weaponName: e.name, n: wr.n, wr };
  }).filter((e) => e.n > 0).sort((a, b) => b.n - a.n);
}

export function buildMatchups(rows: TeamRow[]) {
  const ms = byMatch(rows);
  const withOutcome = (rs: TeamRow[], o: Outcome) => rs.map((r) => ({ weaponId: r.weaponId, weaponName: r.weaponName, outcome: o }));
  return {
    overall: winRate(ms.map((m) => ({ outcome: m.self.outcome }))),
    enemies: tally(ms.map((m) => withOutcome(m.enemies, m.self.outcome))),
    allies: tally(ms.map((m) => withOutcome(m.mates, m.self.outcome))),
  };
}

export type Bucket = { label: "0" | "1" | "2+"; wr: WinRate };

export function buildComps(rows: TeamRow[]) {
  const ms = byMatch(rows);
  const bucket = (count: (m: typeof ms[number]) => number): Bucket[] =>
    (["0", "1", "2+"] as const).map((label) => ({
      label,
      wr: winRate(ms.filter((m) => {
        const c = count(m);
        return label === "2+" ? c >= 2 : c === Number(label);
      }).map((m) => m.self)),
    }));
  const mine = (m: typeof ms[number]) => [m.self, ...m.mates];
  const specials = new Map<string, { name: string; outcomes: { outcome: Outcome }[] }>();
  for (const m of ms) {
    for (const id of new Set(m.enemies.map((r) => r.specialId).filter((x): x is string => !!x))) {
      const e = specials.get(id) ?? { name: m.enemies.find((r) => r.specialId === id)!.specialName ?? "", outcomes: [] };
      e.outcomes.push({ outcome: m.self.outcome });
      specials.set(id, e);
    }
  }
  return {
    myBackline: bucket((m) => mine(m).filter((r) => isBackline(r.weaponId)).length),
    theirBackline: bucket((m) => m.enemies.filter((r) => isBackline(r.weaponId)).length),
    myAnchors: bucket((m) => mine(m).filter((r) => isAnchor(r.weaponId)).length),
    theirAnchors: bucket((m) => m.enemies.filter((r) => isAnchor(r.weaponId)).length),
    enemySpecials: [...specials].map(([specialId, e]) => {
      const wr = winRate(e.outcomes);
      return { specialId, specialName: e.name, n: wr.n, wr };
    }).filter((e) => e.n > 0).sort((a, b) => b.n - a.n),
  };
}

/** Players met at least `min` times as opponents, keyed like the player page (account id, else name + tag). */
export function recurring(rows: TeamRow[], min = 3) {
  const ms = byMatch(rows);
  type Acc = {
    id: string; name: string; nameId: string | null; against: { outcome: Outcome }[]; with: { outcome: Outcome }[];
    weapons: Map<string, { weaponId: string; weaponName: string; n: number }>; last: string;
  };
  const m = new Map<string, Acc>();
  const touch = (r: TeamRow, side: "against" | "with", outcome: Outcome) => {
    const id = r.uid ?? `n:${r.name}#${r.nameId ?? ""}`; // same ids as the player page
    const a: Acc = m.get(id) ?? { id, name: r.name, nameId: r.nameId, against: [], with: [], weapons: new Map(), last: r.playedAt };
    a[side].push({ outcome });
    if (side === "against") {
      const w = a.weapons.get(r.weaponId) ?? { weaponId: r.weaponId, weaponName: r.weaponName, n: 0 };
      w.n++;
      a.weapons.set(r.weaponId, w);
    }
    if (r.playedAt > a.last) a.last = r.playedAt;
    m.set(id, a);
  };
  for (const x of ms) {
    for (const r of x.enemies) touch(r, "against", x.self.outcome);
    for (const r of x.mates) touch(r, "with", x.self.outcome);
  }
  return [...m.values()]
    .filter((a) => a.against.length >= min)
    .map((a) => ({
      id: a.id, name: a.name, nameId: a.nameId, last: a.last,
      against: winRate(a.against), with: winRate(a.with),
      weapons: [...a.weapons.values()].sort((x, y) => y.n - x.n).slice(0, 3),
    }))
    .sort((x, y) => y.against.n - x.against.n || (y.last > x.last ? 1 : -1));
}

/** Modes where you choose your teammates (Open with friends, League / Challenge). */
const PARTY_MODES = new Set(["anarchy_open", "challenge"]);

/** Players you played with at least `min` times in Open and League: your win % with each, and their weapons. */
export function teammates(rows: TeamRow[], min = 5) {
  type Acc = { id: string; name: string; nameId: string | null; all: { outcome: Outcome }[]; open: { outcome: Outcome }[];
    league: { outcome: Outcome }[]; weapons: Map<string, { weaponId: string; weaponName: string; n: number }>; last: string };
  const m = new Map<string, Acc>();
  for (const x of byMatch(rows)) {
    if (!PARTY_MODES.has(x.self.mode)) continue;
    for (const r of x.mates) {
      const id = r.uid ?? `n:${r.name}#${r.nameId ?? ""}`;
      const a: Acc = m.get(id) ?? { id, name: r.name, nameId: r.nameId, all: [], open: [], league: [], weapons: new Map(), last: r.playedAt };
      const o = { outcome: x.self.outcome };
      a.all.push(o);
      (x.self.mode === "anarchy_open" ? a.open : a.league).push(o);
      const w = a.weapons.get(r.weaponId) ?? { weaponId: r.weaponId, weaponName: r.weaponName, n: 0 };
      w.n++;
      a.weapons.set(r.weaponId, w);
      if (r.playedAt > a.last) a.last = r.playedAt;
      m.set(id, a);
    }
  }
  return [...m.values()].filter((a) => a.all.length >= min).map((a) => ({
    id: a.id, name: a.name, nameId: a.nameId, last: a.last,
    with: winRate(a.all), open: winRate(a.open), league: winRate(a.league),
    weapons: [...a.weapons.values()].sort((x, y) => y.n - x.n).slice(0, 3),
  })).sort((x, y) => y.with.n - x.with.n || (y.last > x.last ? 1 : -1));
}
