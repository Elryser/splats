// The opened map (1.9.8): the one moment when the game says for sure where everybody is. The stage on it is the plan's, turned and seen from sixty degrees: once the plan has been laid over
// it, each mark on the map has its place on the plan. A player's map points at each of the three others with a small white triangle, and shows the player themself; whoever comments sees all eight.
import { strokes } from "./trail.js";

/** How steeply the map is seen; the picture this file wants. */
const PITCH = Math.sin((60.3 * Math.PI) / 180), W = 1280, H = 720;
/** What is written over the map, whose it is: [x, y, w, h]. */
const OVER = {
  own: [[20, 10, 120, 110], [460, 10, 360, 95], [1000, 20, 260, 200], [10, 315, 360, 90], [910, 315, 360, 90], [10, 620, 320, 90], [510, 620, 260, 90], [990, 640, 290, 60]],
  cast: [[0, 0, 285, 115], [10, 180, 360, 340], [905, 180, 365, 340], [0, 600, 125, 120]],
};
/** The mask of the stage: its cells, and how sharp the picture has to be there: behind the map everything is blurred. */
const CW = 160, CH = 90, CELL = 8, HW = 640, HH = 360, SHARP = 3.2, CLIP = 40, CLOSE = 2;
/** One cell of a plan's floor, in its own units. */
const Q = 2;

/** @typedef {{ no: number, x: number, y: number, w: number, h: number, floor: Uint8Array, area: number, pts: Float32Array, base: [number, number][], cx: number, cy: number }} Shape what a plan gives to be found on the map
 * @typedef {[number, number, number, number, number, number]} Lay from the plan to a 1280 x 720 picture: x = a X + b Y + c, y = d X + e Y + f */

/** @param {number} no @param {Record<string, string>} shapes @param {{ box: number[] }} info @param {[number, number][]} base the two starts @returns {Shape} */
export function shapeOf(no, shapes, info, base) {
  const [bx, by, bw, bh] = info.box, x = bx - 8, y = by - 8, w = Math.ceil((bw + 16) / Q), h = Math.ceil((bh + 16) / Q), floor = new Uint8Array(w * h), areas = strokes(shapes.f ?? "").filter((a) => a.length > 2);
  let area = 0;
  for (let r = 0; r < h; r++) {
    const Y = y + (r + 0.5) * Q, cuts = [];
    for (const a of areas) for (let i = 1; i < a.length; i++) {
      const [px, py] = a[i - 1], [qx, qy] = a[i];
      if ((py <= Y) !== (qy <= Y)) cuts.push(px + ((Y - py) / (qy - py)) * (qx - px));
    }
    cuts.sort((p, q) => p - q);
    for (let i = 0; i + 1 < cuts.length; i += 2) for (let c = Math.max(0, Math.round((cuts[i] - x) / Q)); c < Math.min(w, Math.round((cuts[i + 1] - x) / Q)); c++) if (!floor[r * w + c]) floor[r * w + c] = 1, area++;
  }
  // The lines drawn on it, as points a few units apart, each with the way it runs: the edges of the floor and of what stands on it.
  const pts = [];
  for (const kind of ["f", "m", "e"]) for (const l of strokes(shapes[kind] ?? "")) for (let i = 1; i < l.length; i++) {
    const [px, py] = l[i - 1], [qx, qy] = l[i], long = Math.hypot(qx - px, qy - py);
    if (long < 1 || long > 260) continue;
    for (let k = 0, n = Math.max(1, Math.round(long / 4)); k < n; k++) pts.push(px + ((qx - px) * (k + 0.5)) / n, py + ((qy - py) * (k + 0.5)) / n, (qx - px) / long, (qy - py) / long);
  }
  return { no, x, y, w, h, floor, area: area * Q * Q, pts: Float32Array.from(pts), base, cx: bx + bw / 2, cy: by + bh / 2 };
}

/** The picture in grey, half as large, and what is written over it. @param {ArrayLike<number>} px RGBA, 1280 x 720 */
function half(px) {
  const g = new Float32Array(HW * HH);
  for (let y = 0, q = 0; y < HH; y++) for (let x = 0; x < HW; x++, q++) {
    const p = (y * 2 * W + x * 2) * 4, r = p + W * 4;
    g[q] = (0.299 * (px[p] + px[p + 4] + px[r] + px[r + 4]) + 0.587 * (px[p + 1] + px[p + 5] + px[r + 1] + px[r + 5]) + 0.114 * (px[p + 2] + px[p + 6] + px[r + 2] + px[r + 6])) / 4;
  }
  return g;
}
const covered = (/** @type {"own" | "cast"} */ kind, /** @type {number} */ x, /** @type {number} */ y) => OVER[kind].some(([a, b, w, h]) => x >= a && x < a + w && y >= b && y < b + h);

/** Where the stage is on the picture: sharp, in one piece, in front of a blur. @param {Float32Array} g @param {"own" | "cast"} kind @returns {{ on: Uint8Array, free: Uint8Array, n: number, x: number, y: number } | null} */
function stageOn(g, kind) {
  const free = new Uint8Array(CW * CH), sharp = new Float32Array(CW * CH);
  for (let y = 0, q = 0; y < CH; y++) for (let x = 0; x < CW; x++, q++) {
    free[q] = covered(kind, x * CELL + CELL / 2, y * CELL + CELL / 2) ? 0 : 1;
    let s = 0;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const X = Math.min(HW - 2, Math.max(1, x * 4 + i)), Y = Math.min(HH - 2, Math.max(1, y * 4 + j)), p = Y * HW + X;
      s += Math.min(CLIP, Math.abs(4 * g[p] - g[p - 1] - g[p + 1] - g[p - HW] - g[p + HW]));
    }
    sharp[q] = s / 16;
  }
  /** @type {Uint8Array} */
  let on = new Uint8Array(CW * CH);
  for (let y = 1; y < CH - 1; y++) for (let x = 1, q = y * CW + 1; x < CW - 1; x++, q++) {
    if (!free[q]) continue;
    const m = (4 * sharp[q] + 2 * (sharp[q - 1] + sharp[q + 1] + sharp[q - CW] + sharp[q + CW]) + sharp[q - CW - 1] + sharp[q - CW + 1] + sharp[q + CW - 1] + sharp[q + CW + 1]) / 16;
    on[q] = m > SHARP ? 1 : 0;
  }
  const grow = (/** @type {Uint8Array} */ a, /** @type {0 | 1} */ v) => {
    const out = new Uint8Array(a.length);
    for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
      let hit = 0;
      for (let j = Math.max(0, y - CLOSE); j <= Math.min(CH - 1, y + CLOSE) && !hit; j++) for (let i = Math.max(0, x - CLOSE); i <= Math.min(CW - 1, x + CLOSE) && !hit; i++) if (a[j * CW + i] === v) hit = 1;
      out[y * CW + x] = hit ? v : 1 - v;
    }
    return out;
  };
  on = grow(grow(on, 1), 0);
  for (let q = 0; q < on.length; q++) on[q] &= free[q];
  // The largest piece.
  const seen = new Int32Array(on.length).fill(-1), stack = [];
  let best = -1, most = 0;
  for (let s = 0; s < on.length; s++) {
    if (!on[s] || seen[s] >= 0) continue;
    let n = 0;
    stack.push(s), seen[s] = s;
    while (stack.length) {
      const q = /** @type {number} */ (stack.pop()), x = q % CW;
      n++;
      for (const r of [x ? q - 1 : -1, x < CW - 1 ? q + 1 : -1, q - CW, q + CW]) if (r >= 0 && r < on.length && on[r] && seen[r] < 0) seen[r] = s, stack.push(r);
    }
    if (n > most) most = n, best = s;
  }
  if (most < 900) return null;
  let sx = 0, sy = 0;
  for (let q = 0; q < on.length; q++) {
    if (seen[q] !== best) on[q] = 0;
    else sx += q % CW, sy += Math.floor(q / CW);
  }
  return { on, free, n: most, x: (sx / most + 0.5) * CELL, y: (sy / most + 0.5) * CELL };
}

/** @param {Shape} s @returns {Lay} */
function lay(s, th, k, u, v) {
  const c = Math.cos(th), n = Math.sin(th);
  return [k * c, -k * n, u - k * (c * s.cx - n * s.cy), k * PITCH * n, k * PITCH * c, v - k * PITCH * (n * s.cx + c * s.cy)];
}
/** How well the plan covers the stage, 0 to 1. @param {Shape} s @param {{ on: Uint8Array, free: Uint8Array }} m @param {Lay} A */
function cover(s, m, A) {
  // From the cells of the picture back to the floor.
  const [a, b, c, d, e, f] = A, det = a * e - b * d, ia = e / det, ib = -b / det, id = -d / det, ie = a / det;
  let both = 0, all = 0;
  for (let y = 0, q = 0; y < CH; y++) {
    const Y = (y + 0.5) * CELL - f;
    let X = (0.5 * CELL - c) * ia + Y * ib, Z = (0.5 * CELL - c) * id + Y * ie;
    for (let x = 0; x < CW; x++, q++, X += CELL * ia, Z += CELL * id) {
      if (!m.free[q]) continue;
      const i = Math.floor((X - s.x) / Q), j = Math.floor((Z - s.y) / Q), on = i >= 0 && j >= 0 && i < s.w && j < s.h && s.floor[j * s.w + i];
      if (on && m.on[q]) both++, all++;
      else if (on || m.on[q]) all++;
    }
  }
  return both / (all || 1);
}

/** Lines of the picture, by the way they run, four of them; how far each dot is from the nearest one that runs so, at most `FAR`; and how close to one a dot taken anywhere is.
 * `NEAR`: how far off still counts, from the first look to the last one. */
const FAR = 15, WAYS = 4, FAINT = 26, NEAR = [6, 3, 1.4];
/** @typedef {{ d: Float32Array[], usual: number[][] }} Lines */
/** @param {Float32Array} g @param {"own" | "cast"} kind @returns {Lines} */
function linesOf(g, kind) {
  const f = new Float32Array(HW * HH), d = Array.from({ length: WAYS }, () => new Float32Array(HW * HH).fill(FAR));
  for (let y = 1; y < HH - 1; y++) for (let x = 1, q = y * HW + 1; x < HW - 1; x++, q++) f[q] = Math.hypot(g[q + 1] - g[q - 1], g[q + HW] - g[q - HW]);
  for (let y = 3; y < HH - 3; y++) for (let x = 3, q = y * HW + 3; x < HW - 3; x++, q++) {
    if (f[q] < FAINT) continue;
    const gx = g[q + 1] - g[q - 1], gy = g[q + HW] - g[q - HW], s = Math.abs(gx) > Math.abs(gy) ? 1 : HW;
    if (f[q] < f[q - s] || f[q] < f[q + s] || covered(kind, x * 2, y * 2)) continue;
    // The way it runs, over what is around it: a splash of ink has none.
    let xx = 0, xy = 0, yy = 0;
    for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) {
      const j = q + v * HW + u, p = g[j + 1] - g[j - 1], r = g[j + HW] - g[j - HW];
      xx += p * p, xy += p * r, yy += r * r;
    }
    if (Math.sqrt((xx - yy) ** 2 + 4 * xy * xy) < 0.75 * (xx + yy)) continue;
    const at = ((0.5 * Math.atan2(2 * xy, xx - yy) + Math.PI / 2 + Math.PI) % Math.PI) * (WAYS / Math.PI), k = Math.round(at) % WAYS, next = (k + (at - Math.round(at) > 0 ? 1 : WAYS - 1)) % WAYS;
    d[k][q] = 0;
    // Between two ways: both.
    if (Math.abs(at - Math.round(at)) > 0.33) d[next][q] = 0;
  }
  for (const a of d) {
    for (let y = 1; y < HH - 1; y++) for (let x = 1, q = y * HW + 1; x < HW - 1; x++, q++) a[q] = Math.min(a[q], a[q - 1] + 1, a[q - HW] + 1, a[q - HW - 1] + 1.41, a[q - HW + 1] + 1.41);
    for (let y = HH - 2; y > 0; y--) for (let x = HW - 2, q = y * HW + x; x > 0; x--, q--) a[q] = Math.min(a[q], a[q + 1] + 1, a[q + HW] + 1, a[q + HW + 1] + 1.41, a[q + HW - 1] + 1.41);
  }
  const usual = NEAR.map((near) => d.map((a) => {
    let n = 0, s = 0;
    for (let y = 20; y < HH - 20; y += 3) for (let x = 90; x < HW - 90; x += 3) if (!covered(kind, x * 2, y * 2)) n++, s += Math.exp(-((a[y * HW + x] / near) ** 2));
    return s / (n || 1);
  }));
  return { d, usual };
}
/** How much of the plan's lines run along lines of the picture, over what chance alone would give. @param {Shape} s @param {Lines} l @param {"own" | "cast"} kind @param {Lay} A @param {number} [look] which of `NEAR` */
function onLines(s, { d, usual }, kind, [a, b, c, e, f, g], look = NEAR.length - 1) {
  const near = NEAR[look], often = usual[look];
  let sum = 0, n = 0;
  for (let i = 0; i < s.pts.length; i += 4) {
    const X = s.pts[i], Y = s.pts[i + 1], x = a * X + b * Y + c, y = e * X + f * Y + g;
    if (x < 6 || y < 6 || x > W - 6 || y > H - 6 || covered(kind, x, y)) continue;
    const dx = a * s.pts[i + 2] + b * s.pts[i + 3], dy = e * s.pts[i + 2] + f * s.pts[i + 3], k = Math.round(((Math.atan2(dy, dx) + Math.PI) % Math.PI) * (WAYS / Math.PI)) % WAYS;
    n++;
    sum += Math.exp(-((d[k][(y >> 1) * HW + (x >> 1)] / near) ** 2)) - often[k];
  }
  return n < 60 ? 0 : sum / n;
}
/** Up and down each number, less and less, as long as it gets better. @param {number[]} p @param {number[]} step @param {(p: number[]) => number} f */
function climb(p, step, f, rounds) {
  let best = f(p), at = [...p], st = [...step];
  for (let r = 0; r < rounds; r++, st = st.map((v) => v / 2)) for (let moved = true; moved;) {
    moved = false;
    for (let i = 0; i < at.length; i++) for (const way of [-1, 1]) {
      const q = [...at];
      q[i] += way * st[i];
      const v = f(q);
      if (v > best + 1e-4) best = v, at = q, moved = true;
    }
  }
  return { at, best };
}

/** From there on the plan covers the stage: any other stage, or another view, stays under it. The lines then say it is that one. */
const COVERS = 0.8, LINED = 0.12;
/** @typedef {{ no: number, lay: Lay, cover: number, lines: number, kind: "own" | "cast" }} Fit */
/**
 * Lays the plan over the opened map. @param {ArrayLike<number>} px RGBA, 1280 x 720 @param {"own" | "cast"} kind whose map @param {Shape[]} plans the one of the stage, or all of them
 * @param {() => Promise<void>} [rest] between two plans @returns {Promise<Fit | null>}
 */
export async function layPlan(px, kind, plans, rest) {
  const g = half(px), m = stageOn(g, kind);
  if (!m) return null;
  /** @type {{ s: Shape, p: number[], v: number }[]} */
  const found = [];
  for (const s of plans) {
    // The two starts are on the left and on the right of the map, more or less turned.
    const [p0, p1] = s.base, a0 = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]), k0 = Math.sqrt((m.n * CELL * CELL) / s.area / PITCH), all = [];
    for (const turn of [0, Math.PI]) for (let ga = -80; ga <= 80; ga += 4) for (const kf of [0.92, 1.02]) for (const du of [-20, 20]) for (const dv of [-15, 15]) {
      const p = [(ga * Math.PI) / 180 - a0 + turn, k0 * kf, m.x + du, m.y + dv];
      all.push({ p, v: cover(s, m, lay(s, p[0], p[1], p[2], p[3])) });
    }
    all.sort((x, y) => y.v - x.v);
    const top = climb(all[0].p, [0.05, 0.05 * k0, 12, 12], (p) => cover(s, m, lay(s, p[0], p[1], p[2], p[3])), 4);
    found.push({ s, p: top.at, v: top.best });
    await rest?.();
  }
  found.sort((x, y) => y.v - x.v);
  const close = found.filter((x) => x.v > COVERS && x.v > found[0].v - 0.05).slice(0, 4);
  if (!close.length) return null;
  const d = linesOf(g, kind), best = close.map(({ s, p, v }) => {
    // The sides of the stage are seen as well, and make it look a little larger than its floor.
    const r = [0.92, 0.96, 1].map((k) => NEAR.reduce((/** @type {{ at: number[], best: number }} */ had, _, look) => climb(had.at, [0.03 / (look + 1), (0.03 * p[1]) / (look + 1), 8 / (look + 1), 8 / (look + 1)], (q) => onLines(s, d, kind, lay(s, q[0], q[1], q[2], q[3]), look), 5), { at: [p[0], p[1] * k, p[2], p[3]], best: 0 })).sort((x, y) => y.best - x.best)[0];
    return { s, v, lay: lay(s, r.at[0], r.at[1], r.at[2], r.at[3]), lines: r.best };
  }).sort((x, y) => y.lines - x.lines)[0];
  if (best.lines < LINED) return null;
  return { no: best.s.no, lay: facing(best.lay, best.s), cover: best.v, lines: best.lines, kind };
}
/** Whoever looks at the map has their own start on the left; a stage is the same from both sides, so the plan may have been laid the other way round. @param {Lay} A @param {Shape} s @returns {Lay} */
function facing(A, { base: [p, q] }) {
  const x = (/** @type {[number, number]} */ [X, Y]) => A[0] * X + A[1] * Y;
  if (x(p) <= x(q)) return A;
  const mx = p[0] + q[0], my = p[1] + q[1];
  return [-A[0], -A[1], A[0] * mx + A[1] * my + A[2], -A[3], -A[4], A[3] * mx + A[4] * my + A[5]];
}
/** Whether the plan is still where it was laid. @param {ArrayLike<number>} px @param {Fit} fit @param {Shape} s */
export const stillLaid = (px, fit, s) => onLines(s, linesOf(half(px), fit.kind), fit.kind, fit.lay);
/** A place of the picture on the plan, in its own units. @param {Lay} A @returns {[number, number]} */
export function toPlan([a, b, c, d, e, f], x, y) {
  const det = a * e - b * d, u = x - c, v = y - f;
  return [(e * u - b * v) / det, (a * v - d * u) / det];
}

/** The white triangle next to a mate, drawn with a line of two dots: its three corners when it points up, and how far from it the mate is. */
const TIP = [0, -6.6], FOOT = [[-7, 6], [7, 6]], BESIDE = 36;
/** The way each of the three points at: the mate on the left of the picture, the one above, the one on the right, as the cards are. */
const POINTS = [{ turn: 3, to: [BESIDE, 0] }, { turn: 0, to: [0, BESIDE - 2] }, { turn: 1, to: [-BESIDE, 0] }];
/** Where the line that goes from each triangle to its card may end. */
const ENDS = [[[356, 356]], [[626, 98], [641, 98], [656, 98]], [[922, 356]]];
/** How white the sides are, and how much more than what is in the triangle and on some side of it; how much of its line is white, for each of the three: all of it would be the edge of a wall. */
const WHITE = 185, STANDS = 95, DASHED = [[0.5, 0.96], [0.5, 0.96], [0.55, 0.96]], HIDDEN = 0.5;
/** Between two triangles the line says more than how white they are: the cross of a fall has the sides of one. */
const TIED = 300, FULL = 0.8;
const turned = (/** @type {number[]} */ [x, y], /** @type {number} */ n) => (n === 0 ? [x, y] : n === 1 ? [-y, x] : n === 2 ? [-x, -y] : [y, -x]);
/** The dots that are looked at, for each of the three. */
const DOTS = POINTS.map(({ turn }) => {
  const c = [TIP, ...FOOT].map((p) => turned(p, turn)), mid = [0, 1].map((k) => (c[0][k] + c[1][k] + c[2][k]) / 3), sides = [], out = [];
  for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) {
    const at = (/** @type {number} */ t, /** @type {number} */ off) => {
      const x = c[i][0] + (c[j][0] - c[i][0]) * t, y = c[i][1] + (c[j][1] - c[i][1]) * t, mx = (c[i][0] + c[j][0]) / 2 - mid[0], my = (c[i][1] + c[j][1]) / 2 - mid[1], l = Math.hypot(mx, my);
      return off ? [Math.round(x + (mx / l) * off), Math.round(y + (my / l) * off)] : [Math.floor(x), Math.floor(y)];
    };
    sides.push([0.14, 0.32, 0.5, 0.68, 0.86].map((t) => at(t, 0)));
    out.push(at(0.25, 5), at(0.5, 5), at(0.75, 5));
  }
  return { sides, out, inside: [[mid[0], mid[1]], [mid[0] + 1, mid[1]], [mid[0], mid[1] + 1], [mid[0] - 1, mid[1]], [mid[0], mid[1] - 1]].map(([x, y]) => [Math.round(x), Math.round(y)]) };
});

/** What the marks are looked for in: the darkest and the lightest of the three colours of each dot, and where the stage is. @typedef {{ px: ArrayLike<number>, low: Uint8Array, high: Uint8Array, box: [number, number, number, number], kind: "own" | "cast" }} View */
/** @param {ArrayLike<number>} px RGBA, 1280 x 720 @param {"own" | "cast"} kind @param {[number, number, number, number]} [box] the part that shows the stage: left, top, right, bottom @returns {View} */
export function viewOf(px, kind, box = [0, 0, W, H]) {
  const low = new Uint8Array(W * H), high = new Uint8Array(W * H);
  for (let q = 0, p = 0; q < low.length; q++, p += 4) {
    const r = px[p], g = px[p + 1], b = px[p + 2];
    low[q] = r < g ? (r < b ? r : b) : g < b ? g : b;
    high[q] = r > g ? (r > b ? r : b) : g > b ? g : b;
  }
  return { px, low, high, box: [Math.max(26, box[0] - 50), Math.max(26, box[1] - 50), Math.min(W - 26, box[2] + 50), Math.min(H - 26, box[3] + 50)], kind };
}
/** @type {Record<string, Uint8Array>} */
const hidden = {};
/** Which dots are under something written over the map. */
const under = (/** @type {"own" | "cast"} */ kind) => (hidden[kind] ??= (() => {
  const m = new Uint8Array(W * H);
  for (const [x, y, w, h] of OVER[kind]) for (let j = Math.max(0, y); j < Math.min(H, y + h); j++) m.fill(1, j * W + Math.max(0, x), j * W + Math.min(W, x + w));
  return m;
})());

/** The three mates of a player's own map, by the triangles that point at them, in the order of their cards: left, up, right; null for one that is down or hidden.
 * @param {View} view @param {{ x: number, y: number, down: boolean }[]} [marks] what is on the map: the white edges of a cross are no triangle @returns {({ x: number, y: number, clear: number } | null)[]} */
export function matesOn({ low: light, box }, marks = []) {
  const over = under("own"), [x0, y0, x1, y1] = box, crosses = marks.filter((m) => m.down);
  // A side falls between two dots: the lightest of the four around a place.
  const side = new Uint8Array(W * H);
  for (let y = Math.max(0, y0 - 10); y < Math.min(H - 1, y1 + 10); y++) for (let q = y * W + x0 - 10, end = y * W + x1 + 10; q < end; q++) side[q] = Math.max(light[q], light[q + 1], light[q + W], light[q + W + 1]);
  /** How much of the way from a triangle to its card is dashes. */
  const dashes = (/** @type {number} */ bx, /** @type {number} */ by, /** @type {number[]} */ [ex, ey]) => {
    const long = Math.hypot(ex - bx, ey - by), n = Math.floor((long - 26) / 3);
    let on = 0, all = 0;
    for (let i = 0; i < n; i++) {
      const f = (16 + i * 3) / long, q = Math.round(by + (ey - by) * f) * W + Math.round(bx + (ex - bx) * f);
      if (over[q]) continue;
      all++;
      let m = 0;
      for (let v = -2 * W; v <= 2 * W && m <= 200; v += W) for (let u = -2; u <= 2; u++) if (light[q + v + u] > m) m = light[q + v + u];
      if (m > 200) on++;
    }
    // Nearly all of it under its own card: nothing is said.
    return all > 6 ? on / all : HIDDEN;
  };
  return DOTS.map((d, k) => {
    const flat = (/** @type {number[][]} */ l) => l.map(([u, v]) => v * W + u), sides = d.sides.map(flat), inside = flat(d.inside), out = flat(d.out), [first, second, third] = sides.map((s) => s[2]), mean = (/** @type {Uint8Array} */ a, /** @type {number} */ q, /** @type {number[]} */ l) => {
      let n = 0;
      for (const o of l) n += a[q + o];
      return n / l.length;
    };
    /** @type {{ x: number, y: number, clear: number, dash: number } | null} */
    let best = null;
    for (let y = y0; y < y1; y++) for (let x = x0, q = y * W + x0; x < x1; x++, q++) {
      if (side[q + first] < WHITE || side[q + second] < WHITE || side[q + third] < WHITE || over[q]) continue;
      const low = Math.min(mean(side, q, sides[0]), mean(side, q, sides[1]), mean(side, q, sides[2]));
      if (low < WHITE || low - mean(light, q, inside) < STANDS || crosses.some((c) => Math.abs(c.x - x) < 12 && Math.abs(c.y - y) < 12)) continue;
      const around = out.map((o) => light[q + o]).sort((a, b) => a - b), clear = low - Math.max(mean(light, q, inside), (around[1] + around[2] + around[3]) / 3);
      if (clear < STANDS) continue;
      const dash = Math.max(...ENDS[k].map((e) => dashes(x, y, e)));
      if (dash >= DASHED[k][0] && dash <= DASHED[k][1] && (!best || clear + TIED * Math.min(dash, FULL) > best.clear + TIED * Math.min(best.dash, FULL))) best = { x: x + POINTS[k].to[0], y: y + POINTS[k].to[1], clear, dash };
    }
    return best;
  });
}

/** The card of the mate the player is about to jump to has an orange edge, whatever the inks are: its upper and its lower side, how far around they are looked for, and how much of them has to be orange. */
const SIDES = [[356, 395], [56, 95], [356, 395]].map(([, low], i) => ({ x: [40, 490, 940][i], w: 300, y: [low - 73, low] })), CHOSEN = 0.75;
/** Which of the three cards is chosen: 0 for the one on the left, 1 above, 2 on the right. @param {ArrayLike<number>} px RGBA, 1280 x 720 @returns {0 | 1 | 2 | null} */
export function chosenOn(px) {
  const i = SIDES.findIndex(({ x, w, y }) => y.every((at) => [-2, -1, 0, 1, 2].some((off) => {
    let n = 0;
    for (let u = 0; u < w; u += 5) {
      const p = ((at + off) * W + x + u) * 4, r = px[p], g = px[p + 1], b = px[p + 2];
      if (r > 140 && r - b > 90 && g > 0.35 * r && g < 0.76 * r) n++;
    }
    return n >= CHOSEN * (w / 5);
  })));
  return i < 0 ? null : /** @type {0 | 1 | 2} */ (i);
}

/** The cross where somebody has just been splatted: its arms, the white on both sides of them, what is black between them. */
const ARM = [3, 4, 5, 6, 7], BLACK = [[0, -10], [0, 10], [-10, 0], [10, 0]], FILL = [[0, -6], [0, 6], [-6, 0], [6, 0]];
const ARMS = [[1, 1], [1, -1], [-1, 1], [-1, -1]].flatMap(([a, b]) => ARM.map((i) => [a * i, b * i])), BORDERS = [[1, 1], [1, -1], [-1, 1], [-1, -1]].flatMap(([a, b]) => [4, 5, 6].flatMap((i) => [[a * (i + 2), b * (i - 1)], [a * (i - 1), b * (i + 2)]]));
/** A mark of somebody alive: a light shape inside a black line, this far from its middle; how many of the ways around find it. */
const RAYS = 16, LINE = [4, 14], CLOSED = 13, DARK = 85, LIKE = 80;
/** A mark has the hue of its ink, give or take, and is lighter than the ink on the ground. */
const HUE = 45, LIGHTER = 40;

const hueOf = (/** @type {number[]} */ [r, g, b]) => {
  const hi = Math.max(r, g, b), d = hi - Math.min(r, g, b);
  return d < 24 ? null : 60 * (hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4);
};
const turns = (/** @type {number} */ a, /** @type {number} */ b) => Math.abs(((a - b + 540) % 360) - 180);

const at = (/** @type {number[][]} */ l) => l.map(([u, v]) => v * W + u);
const Q_BORDERS = at(BORDERS), Q_ARMS = at(ARMS), Q_BLACK = at(BLACK), Q_FILL = at(FILL), Q_RAYS = Array.from({ length: RAYS }, (_, i) => Array.from({ length: LINE[1] }, (_, r) => Math.round(Math.sin((i * 2 * Math.PI) / RAYS) * (r + 1)) * W + Math.round(Math.cos((i * 2 * Math.PI) / RAYS) * (r + 1))));

/** @typedef {{ x: number, y: number, side: 0 | 1, down: boolean, clear: number }} Mark `down`: the cross of somebody who has just been splatted there */
/** The marks of the two teams on the opened map. @param {View} view @param {([number, number, number] | null)[]} inks of the places 0 to 3, then of the four others @returns {Mark[]} */
export function marksOn({ px, low, high, box, kind }, inks) {
  const hues = inks.map((c) => (c ? hueOf(c) : null)), over = under(kind), [x0, y0, x1, y1] = box;
  if (hues[0] === null || hues[1] === null) return [];
  const side = (/** @type {number[]} */ dots) => {
    const c = [0, 0, 0];
    for (const q of dots) for (let k = 0; k < 3; k++) c[k] += px[q * 4 + k] / dots.length;
    const h = hueOf(c);
    if (h === null) return null;
    const a = turns(h, /** @type {number} */ (hues[0])), b = turns(h, /** @type {number} */ (hues[1])), s = a < b ? 0 : 1;
    return Math.min(a, b) > HUE ? null : { s: /** @type {0 | 1} */ (s), light: c[0] + c[1] + c[2] };
  }, ground = inks.map((c) => (c ? c[0] + c[1] + c[2] + LIGHTER : 0)), W63 = 3 * W + 6;
  /** @type {Mark[]} */
  const all = [];
  for (let y = y0; y < y1; y++) for (let x = x0, q = y * W + x0; x < x1; x++, q++) {
    if (over[q]) continue;
    // A cross: quick to rule out by two of its white dots.
    if (low[q + W63] > 140 && low[q - W63] > 140) {
      let white = 0, arms = 0, black = 0;
      for (const o of Q_BORDERS) white += low[q + o];
      for (const o of Q_ARMS) arms += low[q + o];
      white /= Q_BORDERS.length, arms /= Q_ARMS.length;
      for (const o of Q_BLACK) if (high[q + o] < 90) black++;
      if (white > 160 && white - arms > (black > 1 ? 62 : 84)) {
        const s = side(Q_FILL.map((o) => q + o));
        if (s) all.push({ x, y, side: s.s, down: true, clear: white - arms + 40 * black });
        continue;
      }
    }
    if ((x | y) & 1 || high[q] < 130) continue;
    const s = side([q]);
    if (!s || s.light < ground[s.s]) continue;
    let closed = 0, far = 0, near = 99;
    const p = q * 4, r0 = px[p], g0 = px[p + 1], b0 = px[p + 2];
    for (let i = 0; i < RAYS && closed + RAYS - i >= CLOSED; i++) {
      const ray = Q_RAYS[i];
      for (let r = 0; r < ray.length; r++) {
        const n = q + ray[r];
        if (high[n] < DARK) {
          if (r >= LINE[0] - 1) closed++, far = Math.max(far, r), near = Math.min(near, r);
          break;
        }
        // Next to its line a dot is darker, never lighter nor of another colour.
        const off = Math.abs(px[n * 4] - r0) + Math.abs(px[n * 4 + 1] - g0) + Math.abs(px[n * 4 + 2] - b0);
        if (off > (r < 2 ? LIKE : LIKE * 5) || low[n] > low[q] + LIKE) break;
      }
    }
    if (closed >= CLOSED) all.push({ x, y, side: s.s, down: false, clear: closed * 4 - (far - near) * 2 });
  }
  // One mark each: the clearest of those that touch.
  all.sort((a, b) => b.clear - a.clear);
  /** @type {Mark[]} */
  const out = [];
  for (const m of all) if (!out.some((o) => Math.hypot(o.x - m.x, o.y - m.y) < (o.down === m.down ? 11 : 8))) out.push(m);
  return out;
}
/** Where a stage is on the picture, once its plan is laid: left, top, right, bottom. @param {Fit} fit @param {Shape} s @returns {[number, number, number, number]} */
export function boxOf({ lay: [a, b, c, d, e, f] }, s) {
  const all = [[s.x, s.y], [s.x + s.w * Q, s.y], [s.x, s.y + s.h * Q], [s.x + s.w * Q, s.y + s.h * Q]].map(([x, y]) => [a * x + b * y + c, d * x + e * y + f]), of = (/** @type {number} */ k) => all.map((p) => Math.round(p[k]));
  return [Math.min(...of(0)), Math.min(...of(1)), Math.max(...of(0)), Math.max(...of(1))];
}
