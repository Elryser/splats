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

/** Whether the line is on the picture: the dark rings at its two ends. */
export function hasRail(px) {
  return ENDS.every(({ x, y }) => {
    let dark = 0;
    for (let i = 0; i < 16; i++) {
      const p = (Math.round(y + RING * Math.sin((i * Math.PI) / 8)) * W + Math.round(x + RING * Math.cos((i * Math.PI) / 8))) * 4;
      if (Math.max(px[p], px[p + 1], px[p + 2]) < 78) dark++;
    }
    return dark >= 12;
  });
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

/** The number on the flag, white on its ink. */
function numberAt(px, cx) {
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
    if (on && r && r[1] === x) r[1] = x + 1;
    else if (on) runs.push([x, x + 1]);
  }
  const cut = runs.filter(([a, b]) => b - a >= 4).flatMap(([a, b]) => (b - a > 34 ? [] : b - a > 18 ? [[a, (a + b) / 2], [(a + b) / 2, b]] : [[a, b]]));
  if (!cut.length || cut.length > 2) return null;
  let best = null;
  for (const y0 of [3.4, 4.4, 5.4, 6.4, 7.4]) {
    for (const dx of [-1, 0, 1]) {
      let v = 0, s = 0;
      for (const [a, b] of cut) {
        const l = digitLogs(zones(m, BOX.w, BOX.h, (a + b) / 2 - DW / 2 + dx, y0, DW, DH));
        let k = 0;
        for (let q = 1; q < 10; q++) if (l[q] > l[k]) k = q;
        v = v * 10 + k;
        s += l[k] / cut.length;
      }
      if (cut.length > 1 && v < 10) s -= 4;
      if (!best || s > best.s) best = { v, s };
    }
  }
  return best;
}

/**
 * What is left to a side, with how sure it is and whether it is on the flag or only its place. 100 without a flag; null when the line
 * is not there. @param {ArrayLike<number>} px the part of the picture, RGBA @param {number} side 0 yours, 1 theirs @param {number[]} ink the side's own
 */
export function readFlag(px, side, ink) {
  if (!hasRail(px)) return null;
  const l = flagsAt(px, side, ink);
  if (!l.length) return { n: 100, sure: 0.55, place: null };
  let best = null;
  for (const f of l) {
    const place = Math.round(100 - (Math.abs(f.x - MID) / HALF) * 100);
    for (const x of Math.abs(f.x - f.c) > 4 ? [f.x, f.c] : [f.x]) {
      const r = numberAt(px, x), at = Math.round(100 - (Math.abs(x - MID) / HALF) * 100);
      // The digits are believed when the flag stands where such a number would put it.
      if (r && Math.abs(r.v - at) <= 7 && (f.alone || r.s > -0.05) && (!best || r.s > best.s)) best = { n: r.v, s: r.s, place: at };
    }
    if (best && best.s > -0.02) break;
    best ??= f.alone ? { n: Math.min(99, Math.max(0, place)), s: -1.2, place } : null;
  }
  return best ? { n: best.n, sure: Math.exp(best.s), place: best.place } : { n: 100, sure: 0.3, place: null };
}
