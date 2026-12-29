// Reading the strip at the top of the game's picture (1.9.5): who is alive, whose special is ready, the clock and the two
// counters. Pure arithmetic on pixels, the same for a video played in the page and for a picture given by OBS; nothing is kept
// of the picture. Measured on real footage: the eight icons sit on both sides of the clock, and the side with the upper hand has
// the larger ones.
import { digitLogs, GX, GY } from "./digits.js";

/** The strip read, in a 1280 x 720 picture. */
export const STRIP = { x: 240, y: 0, w: 800, h: 140 };
const W = STRIP.w, H = STRIP.h, MID = 400;
/** From the clock to the nearest icon; from the middle of an icon to its sides. */
const FIRST = 84, HALF = 0.363;
/**
 * How far apart the icons are, on the left and on the right (1.9.7): as far on both sides while nobody is ahead, then the side with the upper hand grows and the other one
 * shrinks, twice. Measured on whole matches of the four modes; it was thought that the two always added up to the same, and in an even match three icons were looked for beside
 * where they are.
 */
const LAYOUTS = [[50.2, 64.3], [54, 61], [59, 59], [61, 54], [64.3, 50.2]];
/** The spacing on the right for one on the left, and the other way round. */
export function across(s) {
  const [a, b] = LAYOUTS[0];
  if (s <= a || s >= b) return a + b - s;
  const i = LAYOUTS.findLastIndex(([l]) => l <= s), [l, r] = LAYOUTS[i], [m, q] = LAYOUTS[i + 1];
  return r + ((s - l) / (m - l)) * (q - r);
}
/** How far two ways to place the icons are from each other, on the side where they differ the most. */
export const between = (s, z) => Math.max(Math.abs(s - z), Math.abs(across(s) - across(z)));
/** The spacings tried, on the left: neither side ever moves by more than half a dot from one to the next. */
export const SPACINGS = [];
for (let s = 48; s < 67; s = Math.round((s + (s >= 59 && s < 61 ? 0.2 : 0.5)) * 10) / 10) SPACINGS.push(s);
const NS = SPACINGS.length;
/** Those the game stops at. */
export const STOPS = LAYOUTS.map(([l]) => SPACINGS.reduce((a, b) => (Math.abs(b - l) < Math.abs(a - l) ? b : a)));

/** The centre of an icon: 0 to 3 are your side, from the edge to the clock; 4 to 7 theirs, from the clock to the edge. */
export function iconAt(slot, s) {
  if (slot < 4) return { x: MID - (FIRST + (3 - slot) * s), s };
  const r = across(s);
  return { x: MID + FIRST + (slot - 4) * r, s: r };
}

/** The part of an icon's square that is the icon, in 64ths of its side: a pointed head, then the body. @param {number} X @param {number} Y */
export function onIcon(X, Y) {
  const d = Math.abs(X - 32.5);
  return (Y < 40 && d < 4 + (Y - 3) * 0.93 && d < 29) || (Y >= 40 && Y < 62 && d < 21);
}

const lin = (a, x) => {
  const i = Math.floor(x), f = x - i;
  return i < 0 || i >= a.length - 1 ? 0 : a[i] * (1 - f) + a[i + 1] * f;
};

/** How well each spacing fits: the sides of the eight icons are upright edges, all at once in the right place. */
export function spacingScores(px) {
  const c = new Float32Array(W * 3), y0 = 61, n = 9;
  for (let y = y0; y < y0 + n; y++) {
    for (let x = 0, p = y * W * 4, q = 0; x < W; x++, p += 4, q += 3) {
      c[q] += px[p];
      c[q + 1] += px[p + 1];
      c[q + 2] += px[p + 2];
    }
  }
  const g = new Float32Array(W), m = new Float32Array(W);
  for (let x = 2; x < W - 2; x++) {
    const a = (x + 2) * 3, b = (x - 2) * 3;
    g[x] = Math.min((Math.abs(c[a] - c[b]) + Math.abs(c[a + 1] - c[b + 1]) + Math.abs(c[a + 2] - c[b + 2])) / n, 260);
  }
  for (let x = 1; x < W - 1; x++) m[x] = Math.max(g[x - 1], g[x], g[x + 1]);
  const out = new Float32Array(NS);
  for (let j = 0; j < NS; j++) {
    let e = 0;
    for (let k = 0; k < 8; k++) {
      const { x, s } = iconAt(k, SPACINGS[j]);
      e += lin(m, x - HALF * s) + lin(m, x + HALF * s);
    }
    out[j] = e / 16;
  }
  return out;
}

const median = (list) => {
  const a = [...list].sort((x, y) => x - y);
  return a.length ? a[a.length >> 1] : 0;
};

/** Two parts of an icon's head (1.9.7), in 64ths of its side: under its point, and the point itself. A large weapon may cover one, never both. */
const TIP = { from: 8, to: 20, inside: 3 }, TOP = { from: 5, to: 13, inside: 2 };
/** The middle colour of one of them: the team's ink, or white and pink in turn while the special is ready. */
function headOf(px, x, s, { from, to, inside }) {
  const top = 74 - (64 - s) * 0.25 - s, k = s / 64, r = [], g = [], b = [];
  for (let y = Math.max(0, Math.round(top + from * k)), end = Math.round(top + to * k); y < end; y++) {
    const half = (4 + ((y - top) / k - 3) * 0.93 - inside) * k * 1.04;
    for (let q = Math.round(x - half); q <= Math.round(x + half); q++) {
      const p = (y * W + q) * 4;
      r.push(px[p]);
      g.push(px[p + 1]);
      b.push(px[p + 2]);
    }
  }
  return [median(r), median(g), median(b)];
}

/**
 * The body of an icon, under the weapon: black and grey once splatted, the team's ink otherwise, paler while the special is ready.
 * `dead` from -1.5 (certainly alive) to 1 (certainly not); `ink` the middle colour of the body, `tip` and `top` those of the head.
 */
export function readIcon(px, slot, spacing) {
  const { x, s } = iconAt(slot, spacing), w = 0.3 * s, k = s / 64;
  const x0 = Math.round(x - w), x1 = Math.round(x + w), y0 = Math.round(66 - 7 * k), y1 = Math.round(66 + 6 * k);
  let n = 0, grey = 0, vivid = 0, white = 0, black = 0;
  const r = [], g = [], b = [];
  for (let y = y0; y < y1; y++) {
    for (let q = x0; q < x1; q++) {
      const p = (y * W + q) * 4, R = px[p], G = px[p + 1], B = px[p + 2], hi = Math.max(R, G, B), c = hi - Math.min(R, G, B);
      n++;
      if (c < 34 && hi < 175) grey++;
      if (c < 34 && hi < 60) black++;
      if (c > 80 && hi > 95) vivid++;
      if (hi > 185) white++;
      r.push(R);
      g.push(G);
      b.push(B);
    }
  }
  // An icon that shines may be grey as well, under a grey weapon: only one that is down has black in it.
  const dead = (grey - vivid - white * 0.5) / n;
  return { dead: black / n < 0.07 ? Math.min(dead, 0.3) : dead, ink: [median(r), median(g), median(b)], tip: headOf(px, x, s, TIP), top: headOf(px, x, s, TOP) };
}

/** How full each of the 5 x 7 zones of a rectangle is, slightly turned (`rot`), on a map of 0 to 1. */
export function zones(map, mw, mh, x0, y0, w, h, rot = 0) {
  const out = new Array(GX * GY).fill(0), SS = 3, nx = GX * SS, ny = GY * SS, co = Math.cos(rot), si = Math.sin(rot);
  for (let j = 0; j < ny; j++) {
    const v = ((j + 0.5) / ny - 0.5) * h;
    for (let i = 0; i < nx; i++) {
      const u = ((i + 0.5) / nx - 0.5) * w, x = x0 + w / 2 + u * co - v * si - 0.5, y = y0 + h / 2 + u * si + v * co - 0.5;
      const xi = Math.min(Math.max(Math.floor(x), 0), mw - 2), yi = Math.min(Math.max(Math.floor(y), 0), mh - 2);
      const fx = Math.min(Math.max(x - xi, 0), 1), fy = Math.min(Math.max(y - yi, 0), 1), p = yi * mw + xi;
      out[Math.floor(j / SS) * GX + Math.floor(i / SS)] += (map[p] * (1 - fx) + map[p + 1] * fx) * (1 - fy) + (map[p + mw] * (1 - fx) + map[p + mw + 1] * fx) * fy;
    }
  }
  for (let i = 0; i < out.length; i++) out[i] /= SS * SS;
  return out;
}

/** The map between its darkest and brightest parts, 0 to 1. */
function stretch(map) {
  const a = Float32Array.from(map).sort(), lo = a[Math.floor(a.length * 0.08)], hi = a[Math.floor(a.length * 0.97)], d = Math.max(hi - lo, 40);
  for (let i = 0; i < map.length; i++) map[i] = Math.min(Math.max((map[i] - lo) / d, 0), 1);
  return { map, lo, hi };
}

const CLOCK = { x: 362, y: 34, w: 74, h: 32 }, CELLS = [371, 397, 412];
/** The palest a black may be. */
const GREY = 135;
/** In the last seconds the digits are larger, around the same middle: from this height on. */
const LATE = { k: 1.17, x: 399.2, y: 49.6, h: 25.5 };
/** The two dots between the minutes and the seconds, and how much brighter than what is between them they are. */
const DOTS = { x: 388, w: 6, up: [44, 48.5], mid: [50, 53.5], down: [55, 59.5] }, DOTTED = 0.1;
/** Nothing else written at that place has them (1.9.7): when the map is open, the name of an ally is there, white on black as well. @param {ArrayLike<number>} m @param {number} k the size of the clock */
function dots(m, k) {
  const mean = ([a, b]) => {
    let n = 0, v = 0;
    const X = (x) => Math.round(LATE.x + (x - LATE.x) * k - CLOCK.x), Y = (y) => Math.round(LATE.y + (y - LATE.y) * k - CLOCK.y);
    for (let y = Math.max(0, Y(a)); y < Math.min(CLOCK.h, Y(b)); y++) for (let x = X(DOTS.x); x < X(DOTS.x + DOTS.w); x++, n++) v += m[y * CLOCK.w + x];
    return n ? v / n : 0;
  };
  return Math.min(mean(DOTS.up), mean(DOTS.down)) - mean(DOTS.mid);
}
/**
 * The clock: minutes and seconds with how sure each is, or null when there is no black box with bright digits there (the map is
 * open, a loading screen, another picture).
 */
export function readClock(px) {
  const m = new Float32Array(CLOCK.w * CLOCK.h);
  for (let y = 0, i = 0; y < CLOCK.h; y++) for (let x = 0, p = ((CLOCK.y + y) * W + CLOCK.x) * 4; x < CLOCK.w; x++, p += 4, i++) m[i] = Math.max(px[p], px[p + 1], px[p + 2]);
  const { lo, hi } = stretch(m);
  if (lo > GREY || hi - lo < 90) return null;
  // The box is one flat black, and as much of it is under the digits' light: how black depends on the video (1.9.8).
  const most = Math.max(100 - lo, 0.33 * (hi - lo)) / Math.max(hi - lo, 40);
  let dark = 0;
  for (let i = 0; i < m.length; i++) if (m[i] < most) dark++;
  if (dark / m.length < 0.42) return null;
  const best = (l, max = 9) => l.slice(0, max + 1).reduce((a, v, i, all) => (v > all[a] ? i : a), 0);
  const read = (k) => {
    const w = 15 * k, h = 23 * k, y = k === 1 ? 4 : LATE.y - CLOCK.y - h / 2;
    const logs = CELLS.map((x) => digitLogs(zones(m, CLOCK.w, CLOCK.h, k === 1 ? x - CLOCK.x : LATE.x + (x + 7.5 - LATE.x) * k - w / 2 - CLOCK.x, y, w, h)));
    const d = [best(logs[0], 5), best(logs[1], 5), best(logs[2])];
    return { sec: d[0] * 60 + d[1] * 10 + d[2], sure: dots(m, k) > DOTTED ? Math.exp((logs[0][d[0]] + logs[1][d[1]] + logs[2][d[2]]) / 3) : 0, dots: dots(m, k), logs };
  };
  let top = -1, end = -1;
  for (let y = 0; y < CLOCK.h; y++) {
    let n = 0;
    for (let x = 5; x < CLOCK.w - 5; x++) if (m[y * CLOCK.w + x] > 0.5) n++;
    if (n < 5) continue;
    if (top < 0) top = y;
    end = y + 1;
  }
  const late = end - top > LATE.h, a = read(late ? LATE.k : 1);
  if (a.sure > 0.9) return a;
  const b = read(late ? 1 : LATE.k);
  return b.sure > a.sure && (late || b.sec < 60) ? b : a;
}

const BOX = { w: 61, h: 36, y: 102 }, SIDES = [{ x: 325, rot: 0.05 }, { x: 475, rot: -0.05 }], PITCH = 17.7, DW = 17, DH = 26.5;
/**
 * One of the two counters under the clock: what is left to the side, 100 to 0. Coloured digits on black, or white digits on the
 * team's ink while that side scores (`hold`). null when no number is there. `higher`: Clam Blitz has them a little higher.
 */
export function readCount(px, side, higher = 0) {
  const c = SIDES[side], x0 = c.x - 30, at = (x, y) => ((BOX.y - higher + y) * W + x0 + x) * 4;
  const r = [], g = [], b = [];
  for (let y = 4; y < 28; y++) {
    for (const x of [2, 3, 4, 5, 6, BOX.w - 7, BOX.w - 6, BOX.w - 5, BOX.w - 4, BOX.w - 3]) {
      const p = at(x, y);
      r.push(px[p]);
      g.push(px[p + 1]);
      b.push(px[p + 2]);
    }
  }
  const bg = [median(r), median(g), median(b)], m = new Float32Array(BOX.w * BOX.h);
  for (let y = 0, i = 0; y < BOX.h; y++) {
    for (let x = 0, p = at(0, y); x < BOX.w; x++, p += 4, i++) m[i] = Math.abs(px[p] - bg[0]) + Math.abs(px[p + 1] - bg[1]) + Math.abs(px[p + 2] - bg[2]);
  }
  const { lo, hi } = stretch(m);
  if (hi - lo < 90) return null;
  // Where the number starts and ends says how many digits it has.
  let a = -1, z = -1;
  for (let x = 7; x < BOX.w - 7; x++) {
    let v = 0;
    for (let y = 6; y < 31; y++) v += m[y * BOX.w + x];
    if (v / 25 > 0.16) {
      if (a < 0) a = x;
      z = x + 1;
    }
  }
  const wide = z - a;
  if (a < 0 || wide < 6 || wide > 56) return null;
  const n = wide < 21 ? 1 : wide < 40 ? 2 : 3;
  let best = null;
  for (const y0 of [4.5, 5.5, 6.5]) {
    for (const dx of [-2.4, -1.2, 0, 1.2, 2.4]) {
      const mid = (a + z) / 2 + dx;
      let v = 0, s = 0;
      for (let j = 0; j < n; j++) {
        const l = digitLogs(zones(m, BOX.w, BOX.h, mid - DW / 2 + (j - (n - 1) / 2) * PITCH, y0, DW, DH, c.rot));
        let k = 0;
        for (let q = 1; q < 10; q++) if (l[q] > l[k]) k = q;
        v = v * 10 + k;
        s += l[k] / n;
      }
      if ((n > 1 && v < 10 ** (n - 1)) || v > 100) s -= 4;
      if (!best || s > best.s) best = { v, s };
    }
  }
  if (best.s < -2) return null;
  return { n: best.v, sure: Math.exp(best.s), hold: Math.max(...bg) > 100 };
}

/** The eight icons. */
export const readIcons = (px, spacing) => Array.from({ length: 8 }, (_, k) => readIcon(px, k, spacing));
/** One picture. `spacing`: the one the reader follows, else the best of this picture alone. */
export function readHud(px, spacing) {
  const clock = readClock(px);
  if (!clock) return null;
  if (spacing === undefined) {
    const e = spacingScores(px);
    spacing = SPACINGS[e.indexOf(Math.max(...e))];
  }
  return { clock, spacing, icons: readIcons(px, spacing), counts: [readCount(px, 0), readCount(px, 1)] };
}
/** How far the Clam Blitz counters are above those of Splat Zones. */
export const CLAMS = 3;
