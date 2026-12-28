// What all the films say together (1.9.5): how you go down, who opens the fights, what becomes of the specials, how you do when the
// objective is theirs, nobody's or yours, and what keeps coming back. Counts, and for each finding whether chance would explain it as well.
import type { MatchRow } from "../types.ts";
import type { Digest } from "./store.ts";

/** Films before SPLATS says what comes back. */
export const FILMS_MIN = 8;
/** Uses of the same two specials before their score is given. */
const PAIR_MIN = 3;
const sum = <T>(l: T[], f: (x: T) => number) => l.reduce((a, x) => a + f(x), 0);

/** Two shares compared: the gap in standard errors, null under five on a side. */
export function gap(a: [number, number], b: [number, number]): number | null {
  if (a[1] < 5 || b[1] < 5) return null;
  const p = (a[0] + b[0]) / (a[1] + b[1]), se = Math.sqrt(p * (1 - p) * (1 / a[1] + 1 / b[1]));
  return se ? (a[0] / a[1] - b[0] / b[1]) / se : 0;
}

const PHASES = ["retake", "even", "hold"] as const;
function block(l: Digest[]) {
  const deaths = sum(l, (d) => d.deaths), held = l.filter((d) => d.held !== null), ph = l.flatMap((d) => (d.phases ? [d.phases] : []));
  return {
    matches: l.length, deaths, out: sum(l, (d) => d.out), even: sum(l, (d) => d.even), up: sum(l, (d) => d.up), first: sum(l, (d) => d.first), group: sum(l, (d) => d.group), traded: sum(l, (d) => d.traded),
    specials: sum(l, (d) => d.specials ?? 0), lost: sum(l, (d) => d.lost ?? 0), held: held.length ? sum(held, (d) => d.held!) / held.length : null,
    fights: [0, 1, 2].map((i) => sum(l, (d) => d.fights[i])), opened: [0, 1].map((s) => [sum(l, (d) => d.opened[s][0]), sum(l, (d) => d.opened[s][1])]),
    balance: [0, 1, 2].map((i) => sum(l, (d) => d.balance[i])), wipes: [0, 1].map((i) => sum(l, (d) => d.wipes[i])),
    // Fights won, lost and even by who held the objective, then the takes of each side: how many, points, seconds.
    phases: ph.length ? { ...Object.fromEntries(PHASES.map((k) => [k, [0, 1, 2].map((i) => sum(ph, (x) => x[k][i]))])) as Record<typeof PHASES[number], number[]>, takes: [0, 1].map((s) => [0, 1, 2].map((i) => sum(ph, (x) => x.takes[s][i]))), n: ph.length } : null,
  };
}

/** Your team's specials: each one alone, and two together, with the fights they were used for. */
export function specialPairs(l: Pick<Digest, "together">[]) {
  const by = new Map<string, { a: string; b: string | null; n: number; won: number; lost: number }>();
  for (const [a, b, r] of l.flatMap((d) => d.together ?? [])) {
    const k = `${a}|${b ?? ""}`, e = by.get(k) ?? { a, b, n: 0, won: 0, lost: 0 };
    e.n++;
    if (r === "won") e.won++;
    if (r === "lost") e.lost++;
    by.set(k, e);
  }
  return [...by.values()].filter((e) => e.won + e.lost >= PAIR_MIN).sort((x, y) => Number(!y.b) * -1 + Number(!x.b) || y.won / (y.won + y.lost) - x.won / (x.won + x.lost) || y.n - x.n);
}

/** What comes back from one film to the next, the most frequent first, with how often it was there in the wins and in the losses. */
export function comesBack(l: { found?: Digest["found"]; outcome: string }[]) {
  const by = new Map<string, { id: string; good: boolean; you: boolean; n: number; win: number; loss: number; last: number[] }>();
  l.forEach((d, i) => {
    for (const f of d.found ?? []) {
      const e = by.get(f.id) ?? { id: f.id, good: f.good, you: f.you, n: 0, win: 0, loss: 0, last: [] };
      e.n++;
      if (d.outcome === "win") e.win++;
      if (d.outcome === "loss") e.loss++;
      if (i < 10) e.last.push(i);
      by.set(f.id, e);
    }
  });
  return [...by.values()].filter((e) => e.n >= 2).sort((a, b) => b.n - a.n || a.id.localeCompare(b.id));
}

/** Matches a weapon was met in before it is said how often it puts the player down. */
const MET_MIN = 2;
/** What puts the player down, from the films that say it: each weapon with its falls and the matches it was met in, the most per match first. */
export function killers(l: Pick<Digest, "by" | "faced">[]) {
  const told = l.filter((d) => d.by?.length), by = new Map<string, { id: string; n: number; met: number }>();
  for (const d of told) {
    for (const id of d.faced ?? []) {
      const e = by.get(id) ?? { id, n: 0, met: 0 };
      e.met++;
      e.n += d.by!.filter((x) => x === id).length;
      by.set(id, e);
    }
  }
  const all = sum(told, (d) => d.by!.length);
  return { of: all, matches: told.length, other: sum(told, (d) => d.by!.filter((x) => x === null).length), list: [...by.values()].filter((e) => e.n && (e.met >= MET_MIN || told.length < 4)).sort((a, b) => b.n / b.met - a.n / a.met || b.n - a.n).slice(0, 8) };
}

export function filmSummary(rows: Pick<MatchRow, "key" | "outcome">[], digests: Map<string, unknown>) {
  const l = rows.flatMap((r) => (digests.has(r.key) ? [{ ...(digests.get(r.key) as Digest), outcome: r.outcome as string }] : []));
  const all = block(l), win = block(l.filter((d) => d.outcome === "win")), loss = block(l.filter((d) => d.outcome === "loss"));
  return {
    ...all, win, loss, min: FILMS_MIN, need: Math.max(0, FILMS_MIN - l.length), pairs: specialPairs(l), found: comesBack(l), killers: killers(l),
    // Whoever falls first: how the fight ends, on each side. How often you die outnumbered, in losses and in wins.
    sure: {
      opened: (gap([all.opened[1][1], all.opened[1][0]], [all.opened[0][1], all.opened[0][0]]) ?? 0) >= 1.96,
      out: Math.abs(gap([loss.out, loss.deaths], [win.out, win.deaths]) ?? 0) >= 1.96,
    },
  };
}
