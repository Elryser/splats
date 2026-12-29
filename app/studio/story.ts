// What a map that has just ended was made of (1.9.8): how far behind its winner was, the run that turned it, how many times the lead changed, the four of a side down at once. From its film alone, for whoever
// comments the set: a caster has a minute between two maps, and has not seen everything.
import { type Film, left, turning, wipes } from "../ui/js/vision/facts.js";

/** `behind`: points; `turn`: what the clock showed and the points taken in a row; `wipes`: how many times each side had the other one down, the left of the picture first; `extra`: seconds played after 0:00. */
export type Story = { behind: number; turn: { time: number; points: number } | null; swaps: number; wipes: [number, number]; extra: number };

/** @param won who won, 0 for the four on the left @param total seconds a match of this mode lasts */
export function storyOf(film: Film, won: 0 | 1, total: number): Story {
  const lost = won ? 0 : 1, times = [...new Set([0, 1].flatMap((s) => (film.counts?.[s] ?? []).map(([t]) => t)))].sort((a, b) => a - b);
  let behind = 0, swaps = 0, lead: 0 | 1 | null = null;
  for (const t of times) {
    const x = left(film, won, t), y = left(film, lost, t);
    if (x === null || y === null) continue;
    behind = Math.max(behind, x - y);
    if (x === y) continue;
    const now = x < y ? won : lost;
    if (lead !== null && now !== lead) swaps++;
    lead = now;
  }
  const t = turning(film, won ? "loss" : "win"), down = wipes(film);
  return { behind, turn: t?.points ? { time: Math.max(0, Math.round(total - t.t)), points: t.points } : null, swaps, wipes: [down.filter((d) => d.side === 1).length, down.filter((d) => d.side === 0).length], extra: Math.max(0, Math.round(film.len - total)) };
}
