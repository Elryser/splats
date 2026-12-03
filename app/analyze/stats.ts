import type { Outcome } from "../types.ts";

export type Interval = { lo: number; hi: number };
export type WinRate = { wins: number; losses: number; n: number; rate: number | null; ci: Interval };

/** Wilson score interval for a proportion (95 % by default). */
export function wilson(wins: number, n: number, z = 1.96): Interval {
  if (n === 0) return { lo: 0, hi: 1 };
  const p = wins / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return { lo: Math.max(0, center - margin), hi: Math.min(1, center + margin) };
}

/** Win rate over matches; EXEMPTED_LOSE and DRAW ("excluded") count for neither side. */
export function winRate(rows: { outcome: Outcome }[]): WinRate {
  let wins = 0, losses = 0;
  for (const r of rows) {
    if (r.outcome === "win") wins++;
    else if (r.outcome === "loss") losses++;
  }
  const n = wins + losses;
  return { wins, losses, n, rate: n ? wins / n : null, ci: wilson(wins, n) };
}
