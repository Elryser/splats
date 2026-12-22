// Win % by enemy and ally weapon, and recurring opponents (compositions: composition.ts).
import { winRate, type WinRate } from "./stats.ts";
import { byMatch, type TeamRow } from "./performance.ts";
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

/**
 * One weapon in detail (1.4), against you ("enemies") or with you ("allies"): your win % per rule next to your usual
 * one in that rule, and per map, the most lopsided first. `stages` gives each match's map.
 */
export function matchupDetail(rows: TeamRow[], stages: Map<string, { stageId: string; stageName: string }>, weaponId: string, side: "enemies" | "allies") {
  const ms = byMatch(rows);
  const met = ms.filter((m) => (side === "enemies" ? m.enemies : m.mates).some((r) => r.weaponId === weaponId));
  const outcome = (m: typeof ms[number]) => ({ outcome: m.self.outcome });
  const rules = (["zones", "tower", "rainmaker", "clams", "turf"] as const).flatMap((rule) => {
    const wr = winRate(met.filter((m) => m.self.rule === rule).map(outcome));
    return wr.n ? [{ rule, wr, ref: winRate(ms.filter((m) => m.self.rule === rule).map(outcome)).rate }] : [];
  });
  const byStage = new Map<string, { stageId: string; stageName: string; list: { outcome: Outcome }[] }>();
  for (const m of met) {
    const s = stages.get(m.self.key);
    if (!s) continue;
    const e = byStage.get(s.stageId) ?? { ...s, list: [] };
    e.list.push(outcome(m));
    byStage.set(s.stageId, e);
  }
  const list = [...byStage.values()].map(({ list, ...s }) => ({ ...s, wr: winRate(list) })).filter((s) => s.wr.n);
  return {
    wr: winRate(met.map(outcome)), rules,
    stages: list.sort((a, b) => Math.abs(b.wr.losses - b.wr.wins) - Math.abs(a.wr.losses - a.wr.wins) || b.wr.n - a.wr.n),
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
