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

/** A clock lower than it should be by this much, on that many pictures in a row, is a cut; a match has no more than this to leave out. */
const SKIPPED = 2.2, TIMES = 4, MOST = 280;
/** A recording cut in the middle of a match (1.9.7): what comes after the cut is written where its clock says, as if the missing part had been there. */
export class Skips {
  constructor() {
    /** Seconds of the match left out so far. */
    this.by = 0;
    /** Each cut: its second in the recording, and what is left out from there on. @type {[number, number][]} */
    this.list = [];
    /** @type {{ t: number, gap: number }[]} */
    this.odd = [];
    this.other = false;
  }
  /**
   * @param {number} t second of the recording @param {number | null} sec what its clock shows, null when it is not there @param {number | null} zero when the clock of the match reaches 0:00, in the times
   * given back; null before the match @param {() => boolean} same whether the eight weapons are still those of the match
   * @returns {number | null} the time to write the picture down at; null when it is not to be used
   */
  at(t, sec, zero, same) {
    const now = t + this.by;
    if (sec === null || zero === null || this.other) return now;
    const gap = zero - now - 0.5 - sec;
    if (gap < SKIPPED || gap > MOST) {
      this.odd = [];
      return now;
    }
    if (this.odd.length && Math.abs(gap - this.odd[0].gap) > 1.3) this.odd = [];
    this.odd.push({ t, gap });
    if (this.odd.length < TIMES) return null;
    if (!same()) {
      // Another match: whoever follows this one ends it.
      this.other = true;
      return now;
    }
    const gaps = this.odd.map((o) => o.gap);
    this.by += (Math.min(...gaps) + Math.max(...gaps)) / 2;
    this.list.push([this.odd[0].t, this.by]);
    this.odd = [];
    return t + this.by;
  }
  /** The second of the recording that shows a moment, from the times given by `at`. @param {number} t */
  back(t) {
    return t - (this.list.findLast(([a, by]) => t >= a + by)?.[1] ?? 0);
  }
  /** What the recording holds of a match: from and to in the recording, and the second of the match where each stretch begins.
   * @param {number} start where the match begins, before the recording when its beginning is missing @param {number} len @returns {[number, number, number][]} */
  segs(start, len) {
    const cuts = [[-Infinity, 0], ...this.list], out = [];
    cuts.forEach(([a, by], i) => {
      const from = Math.max(0, i ? a : start), to = Math.min(cuts[i + 1]?.[0] ?? Infinity, start + len - by);
      if (to - from > 1) out.push([from, to, from + by - start]);
    });
    return /** @type {[number, number, number][]} */ (out);
  }
}
