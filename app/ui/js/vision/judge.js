// What the judges show once a match is over (1.9.7): a bar that fills from both ends, each side in its own ink, until the two meet; a knockout fills it
// all. The share of each side says who won, in every mode and in every language: in Turf War nothing else does, and at the end of a tie nothing else can.

/** The bar in a 1280 x 720 picture, and the rows looked at: under what is written on it. */
const BAR = { x: 42, w: 1196 }, ROWS = [670, 673, 676], FROM = 84, TO = 1196;
/** Just under the bar there is the stage from above, in the dark: a ground all in one ink goes on there. */
const UNDER = 696, ELSE = 0.55;
/** The two inks must cover this much of a row; and how close to the middle nothing is sure any more. */
const FULL = 0.93, EVEN = 0.012;

/** Whether a point is of that ink, whatever its light. @param {number[]} ink */
const like = (ink) => {
  const hi = Math.max(...ink), lo = Math.min(...ink), of = ink.map((v) => (v - lo) / (hi - lo || 1));
  return (r, g, b) => {
    const a = Math.max(r, g, b), z = Math.min(r, g, b);
    return a - z < 45 || a < 60 ? 9 : Math.abs((r - z) / (a - z) - of[0]) + Math.abs((g - z) / (a - z) - of[1]) + Math.abs((b - z) / (a - z) - of[2]);
  };
};

/**
 * The share of the first side on the bar, once it is full: 0 to 1; null while there is no such bar, or while it fills.
 * @param {ArrayLike<number>} px the whole picture, 1280 x 720, RGBA @param {(number[] | null)[]} inks the two sides' @returns {number | null}
 */
export function judged(px, inks) {
  if (!inks?.[0] || !inks[1]) return null;
  const is = inks.map((i) => like(/** @type {number[]} */ (i))), found = [];
  let ground = 0;
  for (let x = FROM; x < TO; x += 4) {
    const p = (UNDER * 1280 + x) * 4;
    if (is.some((of) => of(px[p], px[p + 1], px[p + 2]) < 0.6)) ground++;
  }
  if (ground * 4 > (TO - FROM) * ELSE) return null;
  for (const y of ROWS) {
    // Each point is one side's, the other's, or neither's.
    const row = new Int8Array(TO - FROM);
    let own = 0;
    for (let x = FROM; x < TO; x++) {
      const p = (y * 1280 + x) * 4, a = is[0](px[p], px[p + 1], px[p + 2]), b = is[1](px[p], px[p + 1], px[p + 2]);
      if (Math.min(a, b) < 0.6) {
        row[x - FROM] = a < b ? 1 : 2;
        own++;
      }
    }
    if (own / row.length < FULL) return null;
    // One border at most between the two, whichever side is on the left.
    let best = 0, cut = 0, first = 1;
    for (const l of [1, 2]) {
      let n = 0;
      for (const v of row) if (v === 3 - l) n++;
      if (n > best) [best, cut, first] = [n, 0, l];
      for (let i = 0; i < row.length; i++) {
        n += row[i] === l ? 1 : row[i] === 3 - l ? -1 : 0;
        if (n > best) [best, cut, first] = [n, i + 1, l];
      }
    }
    if (best / own < 0.97) return null;
    const part = cut <= 2 ? 0 : cut >= row.length - 2 ? 1 : (cut + FROM - BAR.x) / BAR.w;
    found.push(first === 1 ? part : 1 - part);
  }
  const lo = Math.min(...found), hi = Math.max(...found);
  return hi - lo > 0.03 ? null : (lo + hi) / 2;
}
/** Who won, 0 or 1; null when the two shares are as good as equal. @param {number} share @returns {0 | 1 | null} */
export const winnerOf = (share) => (Math.abs(share - 0.5) < EVEN ? null : share > 0.5 ? 0 : 1);

/** The judges come within this many seconds after the end; their bar must say the same for this long. */
export const JUDGES = 30;
const TWICE = 0.5;
/** Picture after picture, until the bar has stopped filling. */
export class Jury {
  /** @param {(number[] | null)[]} inks the two sides' */
  constructor(inks) {
    this.inks = inks;
    this.share = -9;
    this.since = 0;
  }
  /** @param {ArrayLike<number>} px the whole picture @param {number} t when, in seconds @returns {{ won: 0 | 1 | null, share: number } | null} */
  see(px, t) {
    const share = judged(px, this.inks);
    if (share === null) return null;
    if (Math.abs(share - this.share) > 0.03) {
      this.share = share;
      this.since = t;
      return null;
    }
    return t - this.since < TWICE ? null : { won: winnerOf(share), share };
  }
}
