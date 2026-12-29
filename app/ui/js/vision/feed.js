// The splats of the player whose eyes the picture shows (1.9.5): each one is announced by a black bar at the bottom of the picture,
// two rows at most, the new one under the old one. The bars are followed by what they look like and never read, so it works in every
// language; who went down at that moment is told by the strip at the top. The words of each bar are kept as they look, the sum of its
// pictures: the name of who was splatted is in them (names.js, 1.9.6).
import { CAP, lineAt, ROWS as HIGH } from "./names.js";

/** The rectangle read, in a 1280 x 720 picture, and the two rows of bars in it. */
export const FEED = { x: 440, y: 606, w: 400, h: 110 };
const ROWS = [11, 54], X0 = 74, X1 = 364, CW = 5, CH = 5, GX = Math.floor((X1 - X0) / CW), GY = 5;
/** The same bar from one picture to the next is 0.96 or more; two names after the same word go up to 0.88. */
const SAME = 0.92, RISEN = 0.8;
/** A bar stays about five seconds; not seen for this long, it has left (the map was open, or the match is another one). */
const LIFE = 5.6, AWAY = 0.9;
/** Where the words of a bar are: its first column, how many of them, and the top of its capitals under the row's. They come after its two marks, and the white one is wider for
 * some players: its end was taken for the first letter (1.9.7). */
const WORDS = { x: 88, cols: 278, cap: 7.4, most: 24 };

/** Where a bar starts, before its white mark, and how much of that has to be dark: the ground shows there beside what the opened map or the end of the match write (1.9.7). */
const EDGE = [34, 42], EDGED = 0.75;
/** Nothing is written at the very top of a bar: when there is, something with words of its own stands over it. */
const OVER = 0.05;
/** What the bar of a row looks like, or null when there is none: black, with white letters and the white mark on its left. */
export function readBar(px, row) {
  const top = ROWS[row];
  let dark = 0, n = 0, mark = 0, m = 0, edge = 0, e = 0, over = 0, o = 0;
  for (let y = top + 1; y < top + 4; y++) for (let x = 90; x < X1; x += 2, o++) {
    const p = (y * FEED.w + x) * 4;
    if (Math.min(px[p], px[p + 1], px[p + 2]) > 140) over++;
  }
  for (let y = top + 7; y < top + 31; y += 2) {
    for (let x = EDGE[0]; x < EDGE[1]; x += 2, e++) {
      const p = (y * FEED.w + x) * 4;
      if (Math.max(px[p], px[p + 1], px[p + 2]) < 84) edge++;
    }
    for (let x = 34; x < 366; x += 3) {
      const p = (y * FEED.w + x) * 4, hi = Math.max(px[p], px[p + 1], px[p + 2]);
      n++;
      if (hi < 84) dark++;
    }
    for (let x = 42; x < 64; x += 2) {
      const p = (y * FEED.w + x) * 4;
      m++;
      if (Math.min(px[p], px[p + 1], px[p + 2]) > 140) mark++;
    }
  }
  if (over / o > OVER || edge / e < EDGED || dark / n < 0.5 || mark / m < 0.14) return null;
  const sig = new Float32Array(GX * GY);
  let mean = 0;
  for (let j = 0, i = 0; j < GY; j++) {
    for (let g = 0; g < GX; g++, i++) {
      let v = 0;
      for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
        const p = ((top + 6 + j * CH + y) * FEED.w + X0 + g * CW + x) * 4;
        v += Math.max(0, Math.min(px[p], px[p + 1], px[p + 2]) - 90);
      }
      sig[i] = v;
      mean += v;
    }
  }
  mean /= sig.length;
  let len = 0;
  for (let i = 0; i < sig.length; i++) {
    sig[i] -= mean;
    len += sig[i] * sig[i];
  }
  len = Math.sqrt(len);
  if (len < 1500) return null; // a bar without a word is not one
  for (let i = 0; i < sig.length; i++) sig[i] /= len;
  return sig;
}
/** Two bars compared, one of them a little to the side as well. */
const alike = (a, b) => {
  if (!a || !b) return 0;
  let best = 0;
  for (const d of [0, -1, 1]) {
    let s = 0;
    for (let j = 0; j < GY; j++) for (let g = Math.max(0, d); g < GX + Math.min(0, d); g++) s += a[j * GX + g] * b[j * GX + g - d];
    if (s > best) best = s;
  }
  return best;
};

/** How far the words may stand from where they stood, across and up: a bar slides in, and rises when another one comes (1.9.7). */
const ASIDE = 7, ABOVE = 3, STILL = 0.9;
/** Fewer pictures than this were taken on its way: where it stands comes after them. */
const SETTLED = 4;
/** Where a line of words stands beside the ones summed so far, in points; [0, 0] when it did not move. @param {Float32Array} line @param {{ sum: Float32Array, n: number }} had @returns {[number, number]} */
function moved(line, { sum, n }) {
  const at = (dx, dy) => {
    let ab = 0, aa = 0, bb = 0;
    for (let i = ASIDE; i < WORDS.cols - ASIDE; i += 2) for (let j = ABOVE; j < HIGH - ABOVE; j++) {
      const a = Math.max(0, line[(i + dx) * HIGH + j + dy] - 90), b = Math.max(0, sum[i * HIGH + j] / n - 90);
      ab += a * b;
      aa += a * a;
      bb += b * b;
    }
    return ab / Math.sqrt(aa * bb || 1);
  };
  let best = at(0, 0), to = /** @type {[number, number]} */ ([0, 0]);
  if (best > STILL) return to;
  for (let dy = -ABOVE; dy <= ABOVE; dy++) for (let dx = -ASIDE; dx <= ASIDE; dx++) {
    const v = at(dx, dy);
    if (v > best) best = v, to = [dx, dy];
  }
  return to;
}

/**
 * Follows the two rows. A new bar comes in below and pushes the one that was there above: a bar that seems to change while the one
 * before it is still there and not seen above is something drawn over it, and counts for nothing.
 */
export class Feed {
  constructor() {
    this.kills = [];
    /** The light of the words of each bar, one per splat. @type {{ sum: Float32Array | null, n: number }[]} */
    this.words = [];
    /** @type {{ sig: Float32Array, at: number, seen: number, id: number } | null} */
    this.low = null;
    /** @type {{ sig: Float32Array, at: number, seen: number, id: number } | null} */
    this.high = null;
    /** The row above, one picture before. @type {Float32Array | null} */
    this.above = null;
    this.rise = -9;
    /** Seen once: the next picture says whether it is a bar. @type {{ sig: Float32Array, at: number, seen: number } | null} */
    this.next = null;
  }
  /** The video has gone elsewhere: the bars that stood there are not those that come. */
  elsewhere() {
    this.low = this.high = this.above = this.next = null;
    this.rise = -9;
  }
  /** One picture of the rectangle (RGBA) at time `t`. */
  add(t, px) {
    const up = readBar(px, 0), down = readBar(px, 1);
    this.see(t, up, down);
    // Each bar in its row, as long as it stands still there.
    [[0, this.high, up], [1, this.low, down]].forEach(([row, bar, sig]) => {
      const w = bar && sig && this.words[bar.id];
      if (!w || w.n >= WORDS.most || alike(sig, bar.sig) <= SAME) return;
      const words = (dx = 0, dy = 0) => lineAt(px, FEED.w, WORDS.x + dx, ROWS[row] + WORDS.cap - CAP + dy, 1, WORDS.cols), line = words();
      const [dx, dy] = w.sum ? moved(line, w) : [0, 0], off = dx !== 0 || dy !== 0;
      if (!w.sum || (off && w.n < SETTLED)) return Object.assign(w, { sum: line, n: 1 });
      const l = off ? words(dx, dy) : line;
      for (let i = 0; i < l.length; i++) w.sum[i] += l[i];
      w.n++;
    });
  }
  /** The words of the bar of a splat, as light, column after column; null when it was not seen well enough. @param {number} i */
  line(i) {
    const w = this.words[i];
    return w?.sum && w.n > 1 ? w.sum.map((v) => v / w.n) : null;
  }
  /** @param {number} t @param {Float32Array | null} up @param {Float32Array | null} down */
  see(t, up, down) {
    const is = (a, b) => alike(a, b?.sig) > SAME;
    if (this.low && t - this.low.at > LIFE) this.low = null;
    if (this.high && t - this.high.at > LIFE) this.high = null;
    if (this.next && t - this.next.seen > 0.6) this.next = null;
    // What stands above is not what stood there a moment ago.
    const moved = up && alike(up, this.above) <= SAME;
    this.above = up;
    // The bar that was below is above now: another one is coming in, perhaps still too pale to be seen.
    if (moved && this.low && alike(up, this.low.sig) > RISEN) this.rise = t;
    if (!down) return;
    // Seen once below, and already above: it was a bar, and another one came in.
    if (moved && this.next && alike(up, this.next.sig) > RISEN && !is(down, this.next)) {
      this.keep(this.next, t);
      this.rise = t;
    }
    const pushed = this.low && t - this.rise < 0.8;
    if (is(down, this.low)) {
      this.low.seen = t;
      if (pushed) this.keep({ sig: down, at: this.rise }, t); // the same words again: splatted twice in a row
      return;
    }
    if (pushed) return this.keep({ sig: down, at: this.rise }, t);
    // Coming in from the side it does not look the same at first.
    if (this.low && t - this.low.at < 0.7) {
      this.low.sig = down;
      this.low.seen = t;
      return;
    }
    if (this.low && t - this.low.seen <= AWAY) return;
    if (this.next && is(down, this.next)) return this.keep(this.next, t);
    this.next = { sig: down, at: this.next ? this.next.at : t, seen: t };
  }
  /** @param {{ sig: Float32Array, at: number }} n @param {number} t */
  keep(n, t) {
    this.kills.push(Math.round(n.at * 10) / 10);
    this.words.push({ sum: null, n: 0 });
    this.high = this.low;
    this.low = { sig: n.sig, at: n.at, seen: t, id: this.kills.length - 1 };
    this.next = null;
    this.rise = -9;
  }
}
