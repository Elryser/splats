// A recording made of pieces (1.9.6): highlights one after the other, a recording stopped and started again. Which of what was read is the match that was
// looked for, whether it was left before its end, and what of it was seen.

/** Under this many seconds of one match there is nothing to say about it. */
export const PIECE = 45;
/** The clocks of two matches never show 0:00 this close to each other. */
const SAME = 4;
/** @param {number} a @param {number} b where 0:00 is, in the recording */
export const sameClock = (a, b) => Math.abs(a - b) < SAME;
/** Of the films made since the reading began, the longest one of the match whose clock shows 0:00 at `zero`. @param {any[]} films @param {number} zero */
export const filmOf = (films, zero) => films.filter((f) => sameClock(f.zero, zero)).sort((a, b) => b.to - b.from - (a.to - a.from))[0] ?? null;
/** How many seconds of it were seen. @param {any} f */
export const seenOf = (f) => f.to - f.from - f.blind.reduce((n, [a, b]) => n + b - a, 0);
/**
 * Whether the pictures stop before the match does: the recording ends there, or another clock takes its place at once. A match that is over leaves the screen
 * without a clock for a while. @param {any} f @param {{ end: number, next: number | null }} o `end`: the last second looked at; `next`: when the clock of another match came
 */
export function leftEarly(f, { end, next }) {
  if (f.to > -3 || f.counts.some((c) => c?.at(-1)?.[1] === 0)) return false;
  const last = f.zero + f.to;
  return next !== null ? next - last < 4 : end - last < 2.5;
}
/** The part of a match that was seen, without what is missing before and after. @param {{ len: number, blind: [number, number][] }} film @returns {[number, number]} */
export function seenPart({ len, blind }) {
  const first = blind.find(([a]) => a <= 0.5), last = blind.findLast(([, b]) => b >= len - 0.5);
  return [first ? first[1] : 0, last && last !== first ? last[0] : len];
}
