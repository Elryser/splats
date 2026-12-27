// À retenir when nothing stands out (1.9.4): what holds, what goes down, and one thing to try. Nothing here is "sure" (it would be a
// finding, insights.ts): these are the player's own figures, said with their number of matches.
import type { MatchRow, Rule } from "../types.ts";
import { type WinRate, winRate } from "./stats.ts";

const ENOUGH = 30, BLOCK = 15, BLOCKS = 4, THIRD = 10, DROP = 0.06, FEW = 8, MORE = 0.08;

type Group = { kind: "rule" | "map"; id: string; name: string; rows: MatchRow[] };
export type Solid = { kind: "rule" | "map"; id: string; name: string; wr: WinRate; blocks: WinRate[] };
export type Watch = { kind: "rule" | "map"; id: string; name: string; n: number; steps: WinRate[] };
export type TryIt = {
  kind: "weapon" | "rule"; rule: Rule; weaponId: string | null; weaponName: string | null; wr: WinRate | null;
  usual: { weaponId: string; weaponName: string; wr: WinRate } | null; need: number;
};

const by = <T>(rows: MatchRow[], key: (m: MatchRow) => T) => {
  const m = new Map<T, MatchRow[]>();
  for (const r of rows) m.set(key(r), [...(m.get(key(r)) ?? []), r]);
  return m;
};
const cut = (rows: MatchRow[], parts: number) => Array.from({ length: parts }, (_, i) => rows.slice(Math.round((i * rows.length) / parts), Math.round(((i + 1) * rows.length) / parts)));

export function steady(all: MatchRow[]): { solid: Solid | null; watch: Watch | null; tryIt: TryIt | null } {
  const rows = all.filter((m) => m.outcome === "win" || m.outcome === "loss"), rules = by(rows, (m) => m.rule);
  // One mode only in the page's filters: its maps are what can be told apart.
  const groups: Group[] = rules.size > 1
    ? [...rules].map(([id, l]) => ({ kind: "rule" as const, id, name: id, rows: l }))
    : [...by(rows, (m) => m.stageId)].map(([id, l]) => ({ kind: "map" as const, id, name: l[0].stageName, rows: l }));

  const holds = groups.map((g) => ({ g, wr: winRate(g.rows) })).filter((x) => x.wr.n >= ENOUGH && x.wr.rate! >= 0.5).sort((a, b) => b.wr.ci.lo - a.wr.ci.lo)[0] ?? null;
  const last = holds ? holds.g.rows.slice(-BLOCK * BLOCKS) : [];
  const solid = holds
    ? { kind: holds.g.kind, id: holds.g.id, name: holds.g.name, wr: holds.wr, blocks: cut(last, Math.max(1, Math.min(BLOCKS, Math.floor(last.length / BLOCK)))).map(winRate) }
    : null;

  // Down from one third to the next, and by enough from the first to the last.
  const falls = groups.filter((g) => g.id !== solid?.id && g.rows.length >= THIRD * 3).map((g) => ({ g, steps: cut(g.rows.slice(-90), 3).map(winRate) }))
    .filter(({ steps: [a, b, c] }) => a.rate! >= b.rate! && b.rate! >= c.rate! && a.rate! - c.rate! >= DROP).sort((x, y) => (y.steps[0].rate! - y.steps[2].rate!) - (x.steps[0].rate! - x.steps[2].rate!))[0] ?? null;
  const watch = falls ? { kind: falls.g.kind, id: falls.g.id, name: falls.g.name, n: falls.g.rows.length, steps: falls.steps } : null;

  return { solid, watch, tryIt: tryOne(rules) };
}

/** A weapon that does better than the usual one in a mode but has too few matches to say so; else the mode least played. */
function tryOne(rules: Map<Rule, MatchRow[]>): TryIt | null {
  const found: { gain: number; it: TryIt }[] = [];
  for (const [rule, l] of rules) {
    const w = [...by(l, (m) => m.weaponId)].map(([weaponId, x]) => ({ weaponId, weaponName: x[0].weaponName, wr: winRate(x) })).sort((a, b) => b.wr.n - a.wr.n), usual = w[0];
    if (!usual || usual.wr.n < ENOUGH) continue;
    for (const x of w.slice(1)) {
      const gain = x.wr.rate! - usual.wr.rate!;
      if (x.wr.n >= FEW && x.wr.n < ENOUGH && gain >= MORE) found.push({ gain, it: { kind: "weapon", rule, weaponId: x.weaponId, weaponName: x.weaponName, wr: x.wr, usual, need: ENOUGH - x.wr.n } });
    }
  }
  if (found.length) return found.sort((a, b) => b.gain - a.gain)[0].it;
  if (rules.size < 2) return null;
  const [rule, l] = [...rules].sort((a, b) => a[1].length - b[1].length)[0];
  return l.length < ENOUGH ? { kind: "rule", rule, weaponId: null, weaponName: null, wr: winRate(l), usual: null, need: ENOUGH - l.length } : null;
}
