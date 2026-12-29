// Where the picture of the game is in a window before any clock shows (1.9.8): a page stands still around its video, the video moves, and the line between the two stays where it is. The names on
// the banners come seconds before the first clock, so the first match of a window never seen before needs its place by then. It is only a guess: the banners, the name of the stage or the clock
// have to be read there before it is believed.

/** The window as it is looked at, and how much a point changes when it has moved. */
export const SEEN = { w: 960, h: 540 };
const MOVED = 14;
/** A point that has moved counts for a while, then is forgotten: the window may have been scrolled. */
const NEW = 32, FADES = 3, STILL = 12;
/** Two neighbours that differ this much are on both sides of a line; how fast such a line is learned, and forgotten once it is not there. */
const LINE = 9, LEARNS = 2;
/** Pictures before anything is said. */
const LEAST = 4;
/** The smallest video that is looked for, as a part of the width; how much of a side has to be there, how many lines are tried, the steps along them, and how far from 16:9 four of them may be, in
 * points. */
const SMALLEST = 0.3, LONG = 0.7, MOST = 30, APART = 12, SHAPE = 2;
/** How much of the inside moves at least; how much more of it does than what is around it, and how much of its outline is a line that stays, both on the side where that is least. */
const FULL = 0.04, CLEAR = 0.8;
/** The edge of the window is a line as well, that says less: a page fills its window whatever is in it. */
const AT_EDGE = 0.6;
/** Two places that are one, as a part of the window. */
const SAME = 0.006;

export class Field {
  /** Pictures so far. */
  n = 0;
  /** @param {number} [w] @param {number} [h] the size the window is looked at */
  constructor(w = SEEN.w, h = SEEN.h) {
    this.w = w;
    this.h = h;
    this.clear();
  }
  clear() {
    const { w: W, h: H } = this;
    this.n = 0;
    /** @type {Uint8Array | null} */
    this.last = null;
    this.moved = new Uint8Array(W * H);
    /** The lines that stay: between a point and the one on its left, and between a point and the one above it. */
    this.upright = new Uint8Array(W * H);
    this.level = new Uint8Array(W * H);
    /** Where it was the time before. @type {{ x: number, y: number, w: number } | null} */
    this.was = null;
  }
  /** One picture of the whole window, in the smallest 16:9 one that holds it. @param {ArrayLike<number>} px RGBA */
  add(px) {
    const { w: W, h: H } = this;
    const now = new Uint8Array(W * H), { last, moved, upright, level } = this, learn = (/** @type {Uint8Array} */ to, /** @type {number} */ i, /** @type {number} */ d) => (to[i] += ((d > LINE || d < -LINE ? 255 : 0) - to[i]) >> LEARNS);
    for (let i = 0, p = 0; i < now.length; i++, p += 4) {
      now[i] = (px[p] + 2 * px[p + 1] + px[p + 2]) >> 2;
      if (i % W) learn(upright, i, now[i] - now[i - 1]);
      if (i >= W) learn(level, i, now[i] - now[i - W]);
      if (!last) continue;
      const d = now[i] - last[i];
      moved[i] = d > MOVED || d < -MOVED ? Math.min(255, moved[i] + NEW) : moved[i] - (moved[i] >> FADES);
    }
    this.last = now;
    this.n++;
  }

  /** Where the video is, once two looks in a row agree. @returns {{ x: number, y: number, w: number } | null} */
  place() {
    const at = this.look(), { was } = this;
    this.was = at;
    return at && was && Math.max(Math.abs(at.x - was.x), Math.abs(at.y - was.y), Math.abs(at.w - was.w)) < SAME ? at : null;
  }
  /** The 16:9 part that moves, as parts of the width (x, w) and of the height (y); null while nothing stands out. @returns {{ x: number, y: number, w: number } | null} */
  look() {
    const { w: W, h: H } = this;
    if (this.n < LEAST) return null;
    const sum = (/** @type {(i: number) => number} */ of) => {
      const s = new Int32Array((W + 1) * (H + 1));
      for (let y = 0; y < H; y++) for (let x = 0, line = 0; x < W; x++) {
        line += of(y * W + x);
        s[(y + 1) * (W + 1) + x + 1] = s[y * (W + 1) + x + 1] + line;
      }
      return s;
    }, over = (/** @type {Int32Array} */ s, /** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1) => s[y1 * (W + 1) + x1] - s[y0 * (W + 1) + x1] - s[y1 * (W + 1) + x0] + s[y0 * (W + 1) + x0];
    const moving = sum((i) => (this.moved[i] >= STILL ? 1 : 0)), upright = sum((i) => this.upright[i]), level = sum((i) => this.level[i]);
    /** How much of a part moves; what is out of the window does not. */
    const part = (/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1) => {
      const a = Math.max(0, x0), b = Math.max(0, y0), c = Math.min(W, x1), d = Math.min(H, y1);
      return c <= a || d <= b ? 0 : over(moving, a, b, c, d) / ((x1 - x0) * (y1 - y0));
    };
    /** How much of an upright side, or of a level one, is a line that stays: within a step of it, and at the edge of the window. */
    const side = (/** @type {number} */ x, /** @type {number} */ y0, /** @type {number} */ y1, /** @type {number} */ step) => (x <= 1 || x >= W - 1 ? AT_EDGE : Math.min(1, over(upright, Math.max(0, x - step + 1), Math.max(0, y0), Math.min(W, x + step), Math.min(H, y1)) / 255 / (y1 - y0)));
    const flat = (/** @type {number} */ y, /** @type {number} */ x0, /** @type {number} */ x1, /** @type {number} */ step) => (y <= 1 || y >= H - 1 ? AT_EDGE : Math.min(1, over(level, Math.max(0, x0), Math.max(0, y - step + 1), Math.min(W, x1), Math.min(H, y + step)) / 255 / (x1 - x0)));
    /** Inside against outside, and the line between them: on the side where they say least, then on all of them. */
    const clear = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ band) => {
      const h = Math.round((w * 9) / 16), X = x + w, Y = y + h, wide = 5, l = [
        part(x, y, x + wide, Y) - part(x - wide, y, x, Y), part(X - wide, y, X, Y) - part(X, y, X + wide, Y),
        part(x, y, X, y + wide) - part(x, y - wide, X, y), part(x, Y - wide, X, Y) - part(x, Y, X, Y + wide),
      ], e = [side(x, y, Y, band), side(X, y, Y, band), flat(y, x, X, band), flat(Y, x, X, band)];
      return Math.min(...l) + Math.min(...e) + (l[0] + l[1] + l[2] + l[3] + e[0] + e[1] + e[2] + e[3]) / 16;
    };
    // The four sides are long lines without a gap that stay, which letters in columns are not: only those are tried, the edges of the window with them.
    const known = 1 - (1 - 2 ** -LEARNS) ** this.n, lines = (/** @type {number} */ n, /** @type {number} */ far, /** @type {number} */ run, /** @type {(at: number, from: number, to: number) => number} */ on) => {
      const l = Array.from({ length: n + 1 }, (_, at) => {
        let v = 0;
        for (let from = 0; at > 1 && at < n - 1 && from + run <= far; from += APART) v = Math.max(v, on(at, from, from + run));
        return v / 255 / run / known;
      });
      return [0, ...l.flatMap((v, at) => (v >= LONG && v >= Math.max(l[at - 1] ?? 0, l[at + 1] ?? 0) ? [{ at, v }] : [])).sort((a, b) => b.v - a.v).slice(0, MOST).map((x) => x.at), n];
    }, tall = Math.floor((0.95 * SMALLEST * W * 9) / 16), long = Math.floor(0.95 * SMALLEST * W);
    const cols = lines(W, H, tall, (x, a, b) => over(upright, x, a, x + 1, b)), rows = lines(H, W, long, (y, a, b) => over(level, a, y, b, y + 1));
    let best = { x: 0, y: 0, w: W, v: -1 };
    for (const x of cols) for (const X of cols) {
      const w = X - x, h = (w * 9) / 16;
      if (w < W * SMALLEST) continue;
      for (const y of rows) {
        if (!rows.some((Y) => Math.abs(y + h - Y) <= SHAPE) || part(x, y, X, Math.min(H, Math.round(y + h))) < FULL) continue;
        const v = clear(x, y, w, 2);
        if (v > best.v) best = { x, y, w, v };
      }
    }
    return best.v < CLEAR ? null : { x: best.x / W, y: best.y / H, w: best.w / W };
  }
}

/** The game was never seen much smaller than that in its video, as a part of it; how far out of it may be nothing. */
const LEAST_OF = 0.4, NEAR = 0.012;
/**
 * The video, when the game has to be looked for there rather than where it was the last time: a cast shows it smaller, among its own drawings, and then the last time knows better.
 * @param {{ x: number, y: number, w: number } | null} was @param {{ x: number, y: number, w: number }} video @returns {{ x: number, y: number, w: number } | null}
 */
export function better(was, video) {
  if (!was) return video;
  const inside = was.x >= video.x - NEAR && was.y >= video.y - NEAR && was.x + was.w <= video.x + video.w + NEAR && was.y + was.w <= video.y + video.w + NEAR;
  return inside && was.w >= LEAST_OF * video.w ? null : video;
}
