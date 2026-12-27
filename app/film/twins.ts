// The same situation in other matches (1.9.5): a fight that began with as many players on each side, the same specials ready and the
// objective in the same hands. What was done there and worked is the best answer to what did not here.
import { battles, type Film, left } from "../ui/js/vision/facts.js";
import { runs } from "../ui/js/vision/coach.js";

type Battle = ReturnType<typeof battles>[number];
export type State = { us: number; them: number; ready: [number, number]; holds: 0 | 1 | null; ahead: number | null; late: boolean };
export type Twin = { key: string; from: number; to: number; result: Battle["result"]; gain: number[] | null; far: number };

/** What stood when a fight began. */
export function stateOf(film: Film, f: Battle): State {
  const t = Math.max(0, f.from - 0.2), on = (s: number) => runs(film, s).some((r) => t >= r.from - 1 && t <= r.to + 1), a = left(film, 0, t), b = left(film, 1, t);
  return { us: f.before[0], them: f.before[1], ready: [f.ready[0], f.ready[1]], holds: !film.counts ? null : on(0) ? 0 : on(1) ? 1 : null, ahead: a === null || b === null ? null : b - a, late: film.len - t < 45 };
}
/** How far two situations are from each other: under about two, a player would call them the same. As many players on each side, always. */
export function distance(a: State, b: State): number {
  return 2.5 * (Math.abs(a.us - b.us) + Math.abs(a.them - b.them)) + 0.7 * (Math.abs(a.ready[0] - b.ready[0]) + Math.abs(a.ready[1] - b.ready[1])) + (a.holds === b.holds ? 0 : 1.4) +
    (a.ahead === null || b.ahead === null ? 0 : Math.min(1, Math.abs(a.ahead - b.ahead) / 60)) + (a.late === b.late ? 0 : 0.6);
}
export const NEAR = 2;

/** The fights of other films that began the same way, the other outcome first. `rows`: every film with what says how near its match is. */
export function twins(film: Film, at: number, rows: Iterable<{ key: string; film: Film; same: number }>, max = 6): { state: State; result: Battle["result"]; list: Twin[]; seen: [number, number, number] } | null {
  const f = battles(film).find((x) => Math.abs(x.from - at) < 0.6);
  if (!f) return null;
  const state = stateOf(film, f), all: Twin[] = [];
  for (const r of rows) {
    for (const x of battles(r.film)) {
      if (x.us + x.them < 2) continue;
      const far = distance(state, stateOf(r.film, x));
      if (far <= NEAR) all.push({ key: r.key, from: x.from, to: x.to, result: x.result, gain: x.gain, far: far + r.same });
    }
  }
  const n = (r: Battle["result"]) => all.filter((x) => x.result === r).length, wanted = f.result === "won" ? "lost" : "won";
  // At most two of one match, so that the list shows different answers.
  const by = new Map<string, number>(), list = all.sort((a, b) => Number(b.result === wanted) - Number(a.result === wanted) || a.far - b.far).filter((x) => {
    by.set(x.key, (by.get(x.key) ?? 0) + 1);
    return by.get(x.key)! <= 2;
  }).slice(0, max);
  return { state, result: f.result, list, seen: [n("won"), n("lost"), n("even")] };
}
