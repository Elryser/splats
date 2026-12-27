// What all the films say together (1.9.5): how you go down, who opens the fights, what becomes of the specials. Counts, and for each
// finding whether chance would explain it as well.
import type { MatchRow } from "../types.ts";
import type { Digest } from "./store.ts";

/** Films before SPLATS says what comes back. */
export const FILMS_MIN = 8;
const sum = <T>(l: T[], f: (x: T) => number) => l.reduce((a, x) => a + f(x), 0);

/** Two shares compared: the gap in standard errors, null under five on a side. */
export function gap(a: [number, number], b: [number, number]): number | null {
  if (a[1] < 5 || b[1] < 5) return null;
  const p = (a[0] + b[0]) / (a[1] + b[1]), se = Math.sqrt(p * (1 - p) * (1 / a[1] + 1 / b[1]));
  return se ? (a[0] / a[1] - b[0] / b[1]) / se : 0;
}

function block(l: Digest[]) {
  const deaths = sum(l, (d) => d.deaths), held = l.filter((d) => d.held !== null);
  return {
    matches: l.length, deaths, out: sum(l, (d) => d.out), even: sum(l, (d) => d.even), up: sum(l, (d) => d.up), first: sum(l, (d) => d.first), group: sum(l, (d) => d.group), traded: sum(l, (d) => d.traded),
    specials: sum(l, (d) => d.specials ?? 0), lost: sum(l, (d) => d.lost ?? 0), held: held.length ? sum(held, (d) => d.held!) / held.length : null,
    fights: [0, 1, 2].map((i) => sum(l, (d) => d.fights[i])), opened: [0, 1].map((s) => [sum(l, (d) => d.opened[s][0]), sum(l, (d) => d.opened[s][1])]),
    balance: [0, 1, 2].map((i) => sum(l, (d) => d.balance[i])), wipes: [0, 1].map((i) => sum(l, (d) => d.wipes[i])),
  };
}

export function filmSummary(rows: Pick<MatchRow, "key" | "outcome">[], digests: Map<string, unknown>) {
  const l = rows.flatMap((r) => (digests.has(r.key) ? [{ ...(digests.get(r.key) as Digest), outcome: r.outcome as string }] : []));
  const all = block(l), win = block(l.filter((d) => d.outcome === "win")), loss = block(l.filter((d) => d.outcome === "loss"));
  return {
    ...all, win, loss, min: FILMS_MIN, need: Math.max(0, FILMS_MIN - l.length),
    // Whoever falls first: how the fight ends, on each side. How often you die outnumbered, in losses and in wins.
    sure: {
      opened: (gap([all.opened[1][1], all.opened[1][0]], [all.opened[0][1], all.opened[0][0]]) ?? 0) >= 1.96,
      out: Math.abs(gap([loss.out, loss.deaths], [win.out, win.deaths]) ?? 0) >= 1.96,
    },
  };
}
