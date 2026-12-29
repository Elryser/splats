// What put a player down (1.9.5). The game says it to the player who has just been splatted, and to whoever watches through their eyes: a dark
// bubble in the middle of the picture, with the weapon drawn on it. The words are never read, so any language will do; the drawing is compared with
// the pictures of the weapons in front.
import { likeness } from "./icons.js";
import { ICON } from "./track.js";

/** The rectangle read, in a 1280 x 720 picture. */
export const CAUSE = { x: 500, y: 150, w: 280, h: 170 };
const W = CAUSE.w, N = ICON;
/** The square around the weapon, as large next to it as an icon of the strip is, and the first line of words under it. */
const SIDE = 87.3, LEFT = 44.4, TOP = 6.9, WORDS = { x0: 40, x1: 240, y0: 93, y1: 117 };
/** Under this, it is none of the weapons in front: a bomb, a special, or the water. */
const SURE = 0.6, CLEAR = 0.06;
/** How long a bubble stays at most, and pictures of it before it counts. */
const STAYS = 7, LEAST = 3;

/** Whether the bubble is there: dark behind, white words on it. @param {ArrayLike<number>} px */
export function hasBubble(px) {
  let dark = 0, white = 0, n = 0;
  for (let y = WORDS.y0; y < WORDS.y1; y += 2) {
    for (let x = WORDS.x0; x < WORDS.x1; x += 2, n++) {
      const p = (y * W + x) * 4, hi = Math.max(px[p], px[p + 1], px[p + 2]);
      if (Math.min(px[p], px[p + 1], px[p + 2]) > 195) white++;
      else if (hi < 100) dark++;
    }
  }
  if (white / n < 0.04 || white / n > 0.42 || dark / n < 0.42) return false;
  // Around the weapon as well.
  let k = 0, m = 0;
  for (const [x0, x1, y0, y1] of [[38, 60, 40, 84], [132, 150, 30, 84], [60, 132, 84, 92]]) for (let y = y0; y < y1; y += 3) for (let x = x0; x < x1; x += 3, m++) if (Math.max(px[(y * W + x) * 4], px[(y * W + x) * 4 + 1], px[(y * W + x) * 4 + 2]) < 112) k++;
  return k / m > 0.6;
}

/** The bubbles of a match, each one the sum of its pictures. */
export class Causes {
  /** @type {{ t: number, last: number, n: number, sum: Float32Array, back: number[] }[]} */
  list = [];
  /** @param {number} t @param {ArrayLike<number>} px */
  add(t, px) {
    if (!hasBubble(px)) return;
    let b = this.list.at(-1);
    if (!b || t - b.last > 1 || t - b.t > STAYS || t < b.t) this.list.push(b = { t, last: t, n: 0, sum: new Float32Array(N * N * 3), back: [0, 0, 0] });
    b.last = t;
    if (b.n >= 24) return;
    b.n++;
    for (let j = 0, q = 0; j < N; j++) {
      const y = TOP + ((j + 0.5) / N) * SIDE - 0.5, yi = Math.floor(y), fy = y - yi;
      for (let i = 0; i < N; i++, q += 3) {
        const x = LEFT + ((i + 0.5) / N) * SIDE - 0.5, xi = Math.floor(x), fx = x - xi, p = (yi * W + xi) * 4;
        for (let c = 0; c < 3; c++) b.sum[q + c] += (px[p + c] * (1 - fx) + px[p + 4 + c] * fx) * (1 - fy) + (px[p + W * 4 + c] * (1 - fx) + px[p + W * 4 + 4 + c] * fx) * fy;
      }
    }
    // The bubble's own dark, next to the weapon.
    for (let c = 0; c < 3; c++) b.back[c] += (px[(60 * W + 46) * 4 + c] + px[(60 * W + 140) * 4 + c]) / 2;
  }
  /** What was seen, ready to be compared. @returns {{ t: number, px: Uint8ClampedArray, back: number[] }[]} */
  all() {
    return this.list.filter((b) => b.n >= LEAST).sort((a, b) => a.t - b.t).map((b) => ({ t: b.t, px: Uint8ClampedArray.from(b.sum, (v) => v / b.n), back: b.back.map((v) => v / b.n) }));
  }
}

/**
 * Who it was, for each bubble: the one who has just fallen on the side of the camera, and the weapon in front it looks like.
 * @param {{ t: number, px: Uint8ClampedArray, back: number[] }[]} seen times in seconds from the start of the match
 * @param {{ who: (number | null)[], down: [number, number][][] }} film @param {(k: number) => Float32Array | null | undefined} art the picture of the weapon of a place
 * @returns {[number, number, number | null][]} when, who fell, and who did it: null for a bomb, a special, or two of the same weapon
 */
export function blame(seen, film, art) {
  return seen.flatMap(({ t, px, back }) => {
    // It comes a moment after the fall. Two at once on the same side, and nobody knows whose bubble it is.
    const fell = film.down.flatMap((l, k) => l.filter(([a]) => t - a > -0.8 && t - a < 2.2).map(([a]) => ({ k, a }))), scores = (side) => [0, 1, 2, 3].map((i) => side * 4 + i).map((k) => ({ k, v: art(k) ? likeness(px, back, /** @type {Float32Array} */ (art(k))) : -1 })).sort((x, y) => y.v - x.v);
    const sides = [0, 1].filter((s) => fell.filter((f) => f.k > 3 === s > 0).length === 1), own = sides.map((s) => ({ s, l: scores(1 - s) })).sort((x, y) => y.l[0].v - x.l[0].v)[0];
    if (!own) return [];
    const { a, k } = /** @type {{ k: number, a: number }} */ (fell.find((f) => f.k > 3 === own.s > 0)), [one, two] = own.l;
    return [/** @type {[number, number, number | null]} */ ([a, k, one.v >= SURE && one.v - two.v >= CLEAR ? one.k : null])];
  });
}

/** What another recording of the same match says of the falls, added to what is known: a name takes the place of a doubt, never the other way round.
 * @param {[number, number, number | null][] | undefined} known @param {[number, number, number | null][]} more @returns {[number, number, number | null][] | null} null when it adds nothing */
export function moreBlame(known, more) {
  const out = [...(known ?? [])];
  let new_ = false;
  for (const x of more) {
    const i = out.findIndex(([t, k]) => k === x[1] && Math.abs(t - x[0]) < 1.5);
    if (i < 0) out.push(x);
    else if (out[i][2] === null && x[2] !== null) out[i] = x;
    else continue;
    new_ = true;
  }
  return new_ ? out.sort((a, b) => a[0] - b[0]) : null;
}
