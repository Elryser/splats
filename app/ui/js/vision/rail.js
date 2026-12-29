// The counters of Tower Control and Rainmaker (1.9.5): under the clock, a line from one base to the other, and for each side a flag in
// its ink at the farthest point it has reached, with what is left written on it. Yours goes to the right, theirs to the left; a side
// that has not moved has no flag. The place of the flag tells the number to a few points, its digits tell it exactly.
import { zones } from "./hud.js";
import { digitLogs } from "./digits.js";

/** The part read, in a 1280 x 720 picture. */
export const RAIL = { x: 330, y: 84, w: 620, h: 96 };
const W = RAIL.w, MID = 310, HALF = 297, ENDS = [{ x: 12.6, y: 18.6 }, { x: 606.4, y: 18.6 }], RING = 10.6;
/** The flag's body and the number on it, from its centre. */
const BODY = { top: 60, bottom: 90, half: 25, over: 28, free: 41 }, BOX = { w: 54, h: 34, y: 59 }, DW = 14, DH = 21.8;

const at = (x, y) => (Math.round(y) * W + Math.round(x)) * 4, light = (px, p) => Math.max(px[p], px[p + 1], px[p + 2]), pale = (px, p) => Math.min(px[p], px[p + 1], px[p + 2]);
/** The share of a circle's points for which `on` holds. */
function around(px, x, y, r, on, n = 16) {
  let c = 0;
  for (let i = 0; i < n; i++) {
    const p = at(x + r * Math.cos((i * 2 * Math.PI) / n), y + r * Math.sin((i * 2 * Math.PI) / n));
    if (on(p)) c++;
  }
  return c / n;
}
/** A goal of Rainmaker: a trapezium in its ink between a white crest and a white base. It stands on the way, then takes the place of the end. */
function goal(px, x) {
  let top = 0, low = 0;
  for (let d = -8; d <= 8; d += 2) {
    if (x + d < 0 || x + d >= W) return false;
    if (pale(px, at(x + d, 7)) > 165) top++;
    // Wider than the crest: the ring of the objective is not.
    if ([29, 30, 31].some((y) => pale(px, at(Math.min(Math.max(x + d * 1.8, 0), W - 1), y)) > 160)) low++;
  }
  if (top < 7 || low < 8) return false;
  // Ink between the two, and neither goes on around it: a light wall does.
  const p = at(x, 21), out = [[-15, 7], [15, 7], [0, 1]].filter(([d, y]) => x + d >= 0 && x + d < W && pale(px, at(x + d, y)) > 165).length;
  return light(px, p) - pale(px, p) > 40 && pale(px, p) < 150 && out < 2;
}
/** The dots of the line come every 9.42 points, always at the same places: how much what is on their row beats at that pace, four parts added. */
const EVERY = (2 * Math.PI) / 9.42, PARTS = [[30, 165, -0.8], [165, 300, -1.4], [320, 455, -0.4], [455, 590, -1]];
function dots(px) {
  const row = new Float32Array(W);
  for (let y = 17; y < 21; y++) for (let x = 0, p = y * W * 4; x < W; x++, p += 4) row[x] += (px[p] + px[p + 1] + px[p + 2]) / 12;
  let out = 0;
  for (const [a, b, phase] of PARTS) {
    let re = 0, all = 1, sum = 0;
    for (let x = a - 9; x <= a + 9; x++) sum += row[x];
    for (let x = a; x < b; x++) {
      const q = row[x] - sum / 19;
      re += q * Math.cos(EVERY * x - phase);
      all += Math.abs(q);
      sum += row[Math.min(W - 1, x + 10)] - row[x - 9];
    }
    out += re / all;
  }
  return out;
}
/** Whether the line is on the picture: its two ends, a dark ring or the goal that has moved there, or its dots. @param {ArrayLike<number>} px */
export function hasRail(px) {
  const ends = ENDS.filter(({ x, y }) => around(px, x, y, RING, (p) => light(px, p) < 78) >= 0.75 || goal(px, x)).length;
  return ends === 2 || dots(px) >= (ends ? 0.7 : 1.1);
}
/** Whether a goal of Rainmaker stands on the line: Tower Control has none. @param {ArrayLike<number>} px */
export function hasGoal(px) {
  for (let x = 12; x < W - 12; x++) if (goal(px, x)) return true;
  return false;
}

/** On which sides of the line a goal stands (1.9.8): Rainmaker has one on each, wherever it has moved. @param {ArrayLike<number>} px */
export function hasGoals(px) {
  return [[12, MID - 40], [MID + 40, W - 12]].map(([a, b]) => {
    for (let x = a; x < b; x++) if (goal(px, x)) return x;
    return -1;
  });
}

/** The disc that says where the tower or the Rainmaker is: a white ring while nobody has it, the ink of the side that has it otherwise. */
const DISC = 19, FREE = 13, HELD = 12;
/**
 * Where the objective is: 0 in the middle, 100 at the goal of the side on the left (which pushes to the right), -100 at the other, and which side has it.
 * @param {ArrayLike<number>} px @param {(number[] | null)[]} inks the two inks, the left side's first @returns {{ at: number, side: 0 | 1 | null } | null}
 */
export function readMarker(px, inks) {
  let best = null;
  const own = (ink) => {
    const hi = Math.max(...ink), lo = Math.min(...ink);
    return hi - lo < 40 ? null : (p) => {
      const a = light(px, p), b = pale(px, p);
      return a - b >= 40 && Math.abs(a - hi) < 90 && Math.abs((px[p] - b) / (a - b) - (ink[0] - lo) / (hi - lo)) + Math.abs((px[p + 1] - b) / (a - b) - (ink[1] - lo) / (hi - lo)) + Math.abs((px[p + 2] - b) / (a - b) - (ink[2] - lo) / (hi - lo)) < 0.42;
    };
  }, white = (p) => pale(px, p) > 170;
  const held = inks.map((i) => i && own(i));
  for (let x = 16; x < W - 16; x++) {
    // One point first: most places are not worth a circle.
    const p = at(x, DISC - FREE);
    if (white(p)) {
      const v = around(px, x, DISC, FREE, white, 24);
      // A ring: what is inside it is not white, nor all that is around it.
      if (v >= 0.8 && (!best || v > best.v) && around(px, x, DISC, 9.5, white, 24) < 0.4 && around(px, x, DISC, 18, white, 24) < 0.75) best = { x, v, side: null };
    }
    held.forEach((is, side) => {
      if (!is || !is(at(x, DISC - HELD + 1))) return;
      // A disc of one flat ink with white in the middle, and not a wall behind the line.
      const v = around(px, x, DISC, HELD - 1, is, 24);
      if (v < 0.8 || (best && v <= best.v)) return;
      const p = at(x - HELD + 1, DISC), flat = (q) => Math.abs(px[p] - px[q]) + Math.abs(px[p + 1] - px[q + 1]) + Math.abs(px[p + 2] - px[q + 2]) < 75;
      if (around(px, x, DISC, HELD - 1, flat, 24) < 0.75 || around(px, x, DISC, 18, flat, 24) > 0.7) return;
      let n = 0, w = 0;
      for (let y = -7; y <= 7; y += 2) for (let d = -7; d <= 7; d += 2, n++) if (white(at(x + d, DISC + y))) w++;
      if (w / n > 0.25 && w / n < 0.95) best = { x, v, side };
    });
  }
  return best && { at: Math.round(((best.x - MID) / HALF) * 1000) / 10, side: best.side };
}

/** Where a side's flag may be, the fullest of its ink first, and whether each place stands out from what is around it. */
function flagsAt(px, side, ink) {
  const from = side ? MID - HALF - 6 : MID + 6, to = side ? MID - 6 : MID + HALF + 6, col = new Float32Array(W);
  const hi = Math.max(...ink), lo = Math.min(...ink);
  if (hi - lo < 40) return [];
  // The same hue as the ink, whatever its light: the flag has a grain.
  const own = (x, y) => {
    const p = (y * W + x) * 4, a = Math.max(px[p], px[p + 1], px[p + 2]), b = Math.min(px[p], px[p + 1], px[p + 2]);
    if (a - b < 40 || Math.abs(a - hi) >= 90) return 0;
    let d = 0;
    for (let q = 0; q < 3; q++) d += Math.abs((px[p + q] - b) / (a - b) - (ink[q] - lo) / (hi - lo));
    return d < 0.42 ? 1 : 0;
  };
  const share = (x0, x1, y0, y1) => {
    let c = 0, n = 0;
    for (let y = y0; y < y1; y++) for (let x = Math.max(0, Math.round(x0)); x < Math.min(W, x1); x++, n++) c += own(x, y);
    return n ? c / n : 0;
  };
  for (let x = Math.max(0, from - BODY.half); x < Math.min(W, to + BODY.half); x++) col[x] = share(x, x + 1, BODY.top, BODY.bottom);
  let sum = 0;
  const w = BODY.half * 2, all = [], out = [];
  for (let x = Math.max(0, from - BODY.half); x < Math.min(W, to + BODY.half); x++) {
    sum += col[x] - (x - w >= 0 ? col[x - w] : 0);
    const c = x - BODY.half + 0.5;
    if (c >= from && c <= to && sum / w >= 0.4) all.push({ c, fill: sum / w });
  }
  for (const a of all.sort((p, q) => q.fill - p.fill)) {
    if (out.length >= 5) break;
    if (out.some((o) => Math.abs(o.c - a.c) < 22)) continue;
    // Its middle, from the ink around it.
    let m = 0, s = 0;
    for (let x = Math.max(0, Math.round(a.c) - 32); x <= Math.min(W - 1, Math.round(a.c) + 32); x++) {
      m += col[x] * x;
      s += col[x];
    }
    const x = m / s + 0.5;
    // Above it only its thin stem, nothing of its ink on its sides: otherwise it is a wall or the ground in the same colour.
    out.push({ c: a.c, x, fill: a.fill, alone: share(x - 24, x + 24, BODY.over, BODY.free) < 0.4 && share(x - 46, x - 35, 62, 82) < 0.5 && share(x + 35, x + 46, 62, 82) < 0.5 });
  }
  return out;
}

/** The number on the flag, white on its ink: how sure it is, from 0 (certain) down, and where its middle is. @returns {{ v: number, s: number, x: number } | null} */
export function numberAt(px, cx) {
  const x0 = Math.round(Math.min(Math.max(cx - BOX.w / 2, 0), W - BOX.w)), m = new Float32Array(BOX.w * BOX.h);
  for (let y = 0, i = 0; y < BOX.h; y++) for (let x = 0, p = ((BOX.y + y) * W + x0) * 4; x < BOX.w; x++, p += 4, i++) m[i] = Math.min(px[p], px[p + 1], px[p + 2]);
  const sorted = Float32Array.from(m).sort(), lo = sorted[Math.floor(sorted.length * 0.3)], hi = sorted[Math.floor(sorted.length * 0.97)];
  if (hi - lo < 60) return null;
  for (let i = 0; i < m.length; i++) m[i] = Math.min(Math.max((m[i] - lo - 0.15 * (hi - lo)) / (0.85 * (hi - lo)), 0), 1);
  // The digits, one after the other: white columns between two that are not.
  const runs = [];
  for (let x = 5; x < BOX.w - 5; x++) {
    let v = 0;
    for (let y = 6; y < 27; y++) v += m[y * BOX.w + x];
    const on = v / 21 > 0.17, r = runs.at(-1);
    // A 4 is open at its top: its two strokes, a point or two apart, are one digit (1.9.7).
    if (on && r && (r[1] === x || (x - r[1] <= 2 && x + 1 - r[0] <= 14))) r[1] = x + 1;
    else if (on) runs.push([x, x + 1]);
  }
  const cut = runs.filter(([a, b]) => b - a >= 4).flatMap(([a, b]) => (b - a > 34 ? [] : b - a > 18 ? [[a, (a + b) / 2], [(a + b) / 2, b]] : [[a, b]]));
  if (!cut.length || cut.length > 2) return null;
  // Their own top and bottom (1.9.7): a window a few points too low reads another number, and is sure of it.
  let top = -1, end = -1;
  for (let y = 1; y < BOX.h - 1; y++) {
    let v = 0, n = 0;
    for (const [a, b] of cut) for (let x = Math.floor(a); x < b; x++, n++) v += m[y * BOX.w + x];
    if (v / n < 0.22) {
      // A speck above or below is not a part of them.
      if (top >= 0 && end - top < 14) top = -1;
      else if (top >= 0) break;
      continue;
    }
    if (top < 0) top = y;
    end = y + 1;
  }
  if (top < 0 || end - top < 17 || end - top > 26) return null;
  let v = 0, s = 0;
  for (const [a, b] of cut) {
    const sum = new Float64Array(10);
    for (const dy of [-0.5, 0, 0.5]) for (const dx of [-0.8, 0, 0.8]) digitLogs(zones(m, BOX.w, BOX.h, (a + b) / 2 - DW / 2 + dx, top + dy, DW, end - top)).forEach((l, q) => (sum[q] += Math.exp(l) / 9));
    let k = 0;
    for (let q = 1; q < 10; q++) if (sum[q] > sum[k]) k = q;
    v = v * 10 + k;
    s += Math.log(Math.max(sum[k], 1e-6)) / cut.length;
  }
  return { v, s: cut.length > 1 && v < 10 ? s - 4 : s, x: x0 + (cut[0][0] + cut.at(-1)[1]) / 2 };
}

/** Around the place a flag was last at, and how far down its number may have gone since. */
const STEPS = [0, 2, -2, 5, -5, 9, -9], GONE = 9;
/**
 * What is left to a side, with how sure it is and whether it is on the flag or only its place. 100 without a flag; null when the line
 * is not there. @param {ArrayLike<number>} px the part of the picture, RGBA @param {number} side 0 yours, 1 theirs @param {number[]} ink the side's own
 * @param {{ n: number, far: number } | null} [was] its number the last time, and how far from the middle the flag was (1.9.7): it only goes further
 */
export function readFlag(px, side, ink, was = null) {
  if (!hasRail(px)) return null;
  const x0 = was && MID + (side ? -was.far : was.far);
  if (was && x0 !== null) {
    // Still there: whatever lies behind it, in the same ink or not.
    for (const d of STEPS) {
      const r = numberAt(px, x0 + d);
      if (r && (r.v === was.n ? r.s > -0.6 : r.v < was.n && was.n - r.v <= GONE && r.s > -0.1)) return { n: r.v, sure: Math.exp(r.s), place: r.v, far: Math.abs(r.x - MID) };
    }
  }
  const l = flagsAt(px, side, ink);
  if (!l.length) return { n: 100, sure: 0.55, place: null, far: 0 };
  let best = null;
  for (const f of l) {
    const place = Math.round(100 - (Math.abs(f.x - MID) / HALF) * 100);
    for (const x of Math.abs(f.x - f.c) > 4 ? [f.x, f.c] : [f.x]) {
      const r = numberAt(px, x), at = Math.round(100 - (Math.abs(x - MID) / HALF) * 100);
      // The digits are believed when the flag stands where such a number would put it: a checkpoint takes points without moving it.
      if (r && r.v - at <= 7 && at - r.v <= FEWER && (f.alone || r.s > -0.05) && (!best || r.s > best.s)) best = { n: r.v, s: r.s, place: at, far: Math.abs(r.x - MID) };
    }
    if (best && best.s > -0.02) break;
    best ??= f.alone ? { n: Math.min(99, Math.max(0, place)), s: -1.2, place, far: Math.abs(f.x - MID) } : null;
  }
  return best ? { n: best.n, sure: Math.exp(best.s), place: best.place, far: best.far } : { n: 100, sure: 0.3, place: null, far: 0 };
}
/** How far below its place the number of a flag may be. */
const FEWER = 7;
