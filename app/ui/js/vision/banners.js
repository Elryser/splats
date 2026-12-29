// The eight banners before a match (1.9.8): for three or four seconds the game shows who plays, each name in large letters across a banner of the player's own. The
// letters are all of one ink, whatever is drawn behind them, right in the middle, with nothing above nor below: that is enough to lift them off, and the name can be
// shown before the match has even begun. It is kept like the others (names.js), as a small picture of its letters; nobody reads it here.
import { pack, ROWS, WIDEST } from "./names.js";

/** The two columns, in a 1280 x 720 picture: your side, then theirs, from top to bottom like the strip from left to right. */
export const COLUMNS = [{ x: 0, y: 180, w: 326, h: 416 }, { x: 954, y: 180, w: 326, h: 416 }];
/** The middle of each column, the top of its four banners there, how tall they are and how much they lean. */
const MIDDLE = [160, 1118], TOPS = [194, 293.6, 393.2, 492.8], TALL = 88, LEAN = Math.atan(-0.035);
/** The part of a banner that is looked at, from its middle and from its top: the title, then the name; where the name is in it; the title's first letters. */
const CELL = { u: 130, v: 4, w: 260, h: 62 }, NAME = { v0: 28, v1: 57 }, TITLE = { v0: 5, v1: 19, u0: -148, u1: -88 };
/** How far the inside of a banner is from what is outside at its top and at its bottom, on how many of the sixteen, for the banners to be there. */
const EDGE = 20, EDGES = 11, STRONG = 60;
/** The game is not always placed to the dot: how far up or down its banners may be, and how much farther two hundred dots away from the middle of the picture. */
const OFF = 7, MIDST = 387, FITS = [0, 1, -1, 2, -2, 3, -3].flatMap((b) => Array.from({ length: 2 * OFF + 1 }, (_, i) => /** @type {[number, number]} */ ([i % 2 ? (i + 1) / 2 : -i / 2, b]))).sort((p, q) => Math.abs(p[0]) + Math.abs(p[1]) - Math.abs(q[0]) - Math.abs(q[1]));
/** It is somewhere else when its sides stand out that much more there. */
const MORE = 1.02;
/** Colours looked for on a banner; how far from its own a point of the letters may be. */
const COLOURS = 6, NEAR = [26, 62];
/** The letters: which part of the name's line they take; how much of the lines right above and below; how far from the middle they may stand. */
const SHARE = [0.025, 0.6], CLEAR = 0.035, ASIDE = 16, SHIFTED = 4;
/** Capitals start that far from the top, and are that tall; how tall they are in a name (names.js), and where they start there. */
const CAP = { v: 30, h: 24 }, STEP = CAP.h / 17.5, FROM = CAP.v - 3.6 * STEP;
/** Of a name as it is kept: how light a point of a letter is; how far apart two parts of a letter, and two words, can be; the smallest thing that is written, a dot. */
const FULL = 165, LETTERS = 3, WORDS = 18, DOT = 8;
/** Pictures added up at most, and names needed. */
const MOST = 8, NAMES = 4;

const C = Math.cos(LEAN), S = Math.sin(LEAN);
/** A point of a banner, in the picture of its column. */
function at(px, col, x, y, c) {
  const A = COLUMNS[col], u = x - A.x - 0.5, v = y - A.y - 0.5, i = Math.max(0, Math.min(A.w - 2, Math.floor(u))), j = Math.max(0, Math.min(A.h - 2, Math.floor(v))), f = Math.max(0, Math.min(1, u - i)), g = Math.max(0, Math.min(1, v - j)), p = (j * A.w + i) * 4 + c, q = p + A.w * 4;
  return (px[p] * (1 - f) + px[p + 4] * f) * (1 - g) + (px[q] * (1 - f) + px[q + 4] * f) * g;
}
const spot = (col, row, u, v) => [MIDDLE[col] + u * C - v * S, TOPS[row] + u * S + v * C];
/** @typedef {[number, number]} Fit how many dots lower the banners are, and how many more two hundred dots further down */
const lower = (/** @type {Fit} */ [a, b], y) => Math.round(a + (b * (y - MIDST)) / 200);

/** How much changes across the upper and the lower side of a banner, were it that many dots lower. */
function across(px, col, row, [v, way], low) {
  let d = 0;
  for (let c = 0; c < 3; c++) {
    let a = 0, b = 0, m = 0;
    for (let u = -140; u <= 140; u += 7, m++) {
      const [x, y] = spot(col, row, u, v);
      a += at(px[col], col, x, y + low + 2 * way, c);
      b += at(px[col], col, x, y + low - 2 * way, c);
    }
    d += Math.abs(a - b) / m;
  }
  return Math.min(STRONG, d / 3);
}
const SIDES = [0, 1].flatMap((col) => [0, 1, 2, 3].flatMap((row) => [[0, 1], [TALL, -1]].map((side) => ({ col, row, side, y: TOPS[row] + side[0] }))));
/** Whether the eight banners are on the picture: their upper and lower sides all lean the same way, each in its place. @param {ArrayLike<number>[]} px the two columns
 * @param {Fit | null} [had] where they were a moment ago @returns {Fit | null} how far from their places they are, all together */
export function bannersIn(px, had = null) {
  if (had && SIDES.filter((s) => across(px, s.col, s.row, s.side, lower(had, s.y)) > EDGE).length >= EDGES) return had;
  const all = SIDES.map((s) => Array.from({ length: 2 * OFF + 1 }, (_, i) => across(px, s.col, s.row, s.side, i - OFF)));
  /** @type {{ fit: Fit, sum: number } | null} */
  let best = null;
  for (const fit of FITS) {
    let n = 0, sum = 0;
    SIDES.forEach((s, i) => {
      const v = all[i][lower(fit, s.y) + OFF] ?? 0;
      sum += v;
      if (v > EDGE) n++;
    });
    if (n >= EDGES && (!best || sum > best.sum * MORE)) best = { fit, sum };
  }
  return best && best.fit;
}

/** The ink of the letters on a banner, how far from it one may go, and how far from `mid` they stand. @param {Float32Array} cell @param {number} mid @returns {{ ink: number[], far: number, aside: number } | null} */
function inkOf(cell, mid) {
  const pts = [];
  for (let v = NAME.v0; v < NAME.v1; v++) for (let u = 8; u < CELL.w - 8; u += 2) pts.push(((v - CELL.v) * CELL.w + u) * 3);
  const away = (p, k) => (cell[p] - k[0]) ** 2 + (cell[p + 1] - k[1]) ** 2 + (cell[p + 2] - k[2]) ** 2;
  // The first colours as far from each other as they can be, then each one in the middle of its own points.
  const inks = [[cell[pts[0]], cell[pts[0] + 1], cell[pts[0] + 2]]], near = new Float32Array(pts.length).fill(1e9);
  while (inks.length < COLOURS) {
    let far = 0;
    pts.forEach((p, i) => {
      near[i] = Math.min(near[i], away(p, inks.at(-1)));
      if (near[i] > near[far]) far = i;
    });
    if (near[far] < 200) break;
    inks.push([cell[pts[far]], cell[pts[far] + 1], cell[pts[far] + 2]]);
  }
  for (let turn = 0; turn < 8; turn++) {
    const sum = inks.map(() => [0, 0, 0, 0]);
    for (const p of pts) {
      let k = 0;
      for (let i = 1; i < inks.length; i++) if (away(p, inks[i]) < away(p, inks[k])) k = i;
      for (let c = 0; c < 3; c++) sum[k][c] += cell[p + c];
      sum[k][3]++;
    }
    sum.forEach((s, k) => s[3] && (inks[k] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]));
  }
  let best = null;
  inks.forEach((ink, k) => {
    // Two shades of the same letters are one ink.
    const others = inks.filter((q, i) => i !== k).map((q) => Math.hypot(...q.map((v, c) => v - ink[c]))).filter((d) => d > 44), far = Math.min(NEAR[1], Math.max(NEAR[0], Math.min(...others, 200) * 0.5)), on = (u, v) => u >= 0 && u < CELL.w && away(((v - CELL.v) * CELL.w + u) * 3, ink) < far * far;
    const share = (u0, u1, v0, v1) => {
      let n = 0, m = 0;
      for (let v = v0; v < v1; v++) for (let u = u0; u < u1; u++, m++) if (on(u, v)) n++;
      return n / m;
    };
    const line = share(8, CELL.w - 8, NAME.v0, NAME.v1);
    if (line < SHARE[0] || line > SHARE[1] || (share(8, CELL.w - 8, 22, 27) + share(8, CELL.w - 60, 58, 62)) / 2 > CLEAR) return;
    // Letters are thick, a pattern is not; and they stand right in the middle.
    let thick = 0, a = -1, b = -1;
    /** @type {number[][]} */
    const inside = [[], [], []];
    for (let u = 3; u < CELL.w - 3; u++) {
      let n = 0;
      for (let v = NAME.v0 + 2; v < NAME.v1 - 3; v++) if (on(u, v) && on(u - 1, v) && on(u + 1, v) && on(u, v - 1) && on(u, v + 1)) {
        n++;
        for (let c = 0; c < 3; c++) inside[c].push(cell[((v - CELL.v) * CELL.w + u) * 3 + c]);
      }
      thick += n;
      if (n < 2) continue;
      if (a < 0) a = u;
      b = u;
    }
    const aside = (a + b) / 2 - mid;
    if (a < 0 || Math.abs(aside) > ASIDE) return;
    const v = thick / (line * (CELL.w - 16) * (NAME.v1 - NAME.v0)) - Math.abs(aside) / 40;
    // Their sides are mixed with what is behind them: the ink is what most of the inside is.
    if (!best || v > best.v) best = { v, ink: inside.map((l) => l.sort((p, q) => p - q)[l.length >> 1]), far, aside };
  });
  return best && best.v > 0.3 ? best : null;
}
/** The name on a banner, as light as its letters are of their ink. @param {Float32Array} cell @param {number} [mid] where its middle is @returns {{ pic: import("./names.js").Pic, aside: number } | null} */
function nameOn(cell, mid = CELL.u) {
  const k = inkOf(cell, mid);
  if (!k) return null;
  const cols = Math.min(WIDEST, Math.floor(CELL.w / STEP)), line = new Float32Array(cols * ROWS);
  for (let i = 0, q = 0; i < cols; i++) for (let j = 0; j < ROWS; j++, q++) {
    const u = Math.min(CELL.w - 1.001, Math.max(0, mid + (i + 0.5 - cols / 2) * STEP)), v = Math.min(CELL.h - 1.001, Math.max(0, FROM + (j + 0.5) * STEP - CELL.v)), x = Math.floor(u), y = Math.floor(v), f = u - x, g = v - y;
    let d = 0;
    for (let c = 0; c < 3; c++) {
      const p = (y * CELL.w + x) * 3 + c, r = p + CELL.w * 3;
      d += ((cell[p] * (1 - f) + cell[p + 3] * f) * (1 - g) + (cell[r] * (1 - f) + cell[r + 3] * f) * g - k.ink[c]) ** 2;
    }
    line[q] = 255 * Math.max(0, Math.min(1, 1.5 - Math.sqrt(d) / k.far));
  }
  // Only what holds together around the middle: a spot of the same colour further away is a part of the drawing, a tiny one as well, wherever it is.
  /** @type {{ a: number, b: number, ink: number }[]} */
  const parts = [];
  for (let i = 0; i < cols; i++) {
    let n = 0;
    for (let j = 2; j < ROWS - 2; j++) if (line[i * ROWS + j] > FULL) n++;
    if (!n) continue;
    const last = parts.at(-1);
    if (last && i - last.b <= LETTERS) last.b = i, last.ink += n;
    else parts.push({ a: i, b: i, ink: n });
  }
  const all = parts.filter((p) => p.ink >= DOT), far = (p) => Math.max(0, p.a - cols / 2, cols / 2 - p.b);
  if (!all.length) return null;
  let a = all.reduce((n, p, i) => (far(p) < far(all[n]) ? i : n), 0), b = a;
  while (a > 0 && all[a].a - all[a - 1].b < WORDS) a--;
  while (b < all.length - 1 && all[b + 1].a - all[b].b < WORDS) b++;
  return all[b].b - all[a].a < 3 ? null : { pic: pack(line, all[a].a, all[b].b + 1), aside: k.aside };
}

/** The banners of one match, over the pictures that show them. */
export class Banners {
  constructor() {
    this.clear();
  }
  clear() {
    this.n = 0;
    /** @type {Float32Array[]} */
    this.cells = [];
    this.light = 0;
    this.done = 0;
    /** @type {(import("./names.js").Pic | null)[] | null} */
    this.pics = null;
    /** @type {Fit | null} */
    this.fit = null;
  }
  /** One picture. @param {ArrayLike<number>[]} px the two columns @returns {boolean} whether the banners are there */
  add(px) {
    const fit = bannersIn(px, this.fit);
    if (!fit) return false;
    const cells = Array.from({ length: 8 }, (_, k) => {
      const col = k >> 2, row = k & 3, low = lower(fit, TOPS[row] + TALL / 2), out = new Float32Array(CELL.w * CELL.h * 3);
      for (let v = 0, q = 0; v < CELL.h; v++) for (let u = 0; u < CELL.w; u++) {
        const [x, y] = spot(col, row, u - CELL.u + 0.5, v + CELL.v + 0.5);
        for (let c = 0; c < 3; c++, q++) out[q] = at(px[col], col, x, y + low, c);
      }
      return out;
    }), light = cells.reduce((n, c) => n + c.reduce((s, v) => s + v, 0) / c.length, 0) / 8;
    // They come in and go out in a white veil: those pictures are left out.
    if (this.n && light < this.light - 6) this.clear();
    if (this.n && light > this.light + 6) return true;
    if (this.n >= MOST) return true;
    this.fit = fit;
    this.light = light;
    this.n++;
    if (this.n === 1) this.cells = cells;
    else cells.forEach((c, k) => c.forEach((v, q) => (this.cells[k][q] += v)));
    return true;
  }
  /** The eight names so far, null where nothing stands out; null for all when too few do. */
  names() {
    if (!this.n || this.done === this.n) return this.pics;
    this.done = this.n;
    const cells = this.cells.map((c) => c.map((v) => v / this.n)), l = cells.map((c) => nameOn(c)), sides = l.flatMap((x) => (x ? [x.aside] : [])).sort((p, q) => p - q), side = sides[sides.length >> 1] ?? 0;
    // All of them to the same side: the whole game is, and those that were too far from the middle are in their place.
    if (sides.length < 8 && Math.abs(side) > SHIFTED) cells.forEach((c, k) => (l[k] ??= nameOn(c, CELL.u + side)));
    return this.pics = l.filter(Boolean).length >= NAMES ? l.map((x) => x && x.pic) : null;
  }
}
