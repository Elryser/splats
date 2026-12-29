// Which stage it is, from the picture where the game shows all of it from straight above (1.9.6): just before the start, while the clock still waits, and
// behind the result. No picture of a stage is needed for that: the lines of Sunfish's plans are laid over the lines of the picture, at every size and every
// quarter turn, and one stage holds far better than the others. All sizes are those of a picture of 640 × 360.
import { strokes } from "./trail.js";

export const W = 640, H = 360;
const WAYS = 4, FAR = 11;
/** What the game writes over that view: the strip and the word in the middle before the start; the band, the two judges and their stickers behind the result. */
export const OVER = {
  start: [[0, 0, 640, 56], [160, 146, 480, 206], [0, 300, 62, 360], [0, 56, 82, 92], [560, 254, 624, 312]],
  end: [[0, 0, 640, 84], [0, 268, 640, 360], [0, 48, 222, 272], [500, 218, 640, 280], [522, 84, 640, 186]],
};

/** The lines of a picture by their way: how far each place is from the nearest one. @param {Uint8ClampedArray | Uint8Array} rgba @param {number[][]} over places not to look at */
export function linesAbove(rgba, over) {
  const n = W * H, a = new Float32Array(n * 3), b = new Float32Array(n * 3), hide = new Uint8Array(n);
  for (const [x0, y0, x1, y1] of over) for (let y = y0; y < y1; y++) hide.fill(1, y * W + x0, y * W + x1);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) a[i * 3 + c] = rgba[i * 4 + c];
  // Softened both ways, so that the grain of the picture and the leaves of the trees say less.
  const row = W * 3;
  for (let i = 0; i < b.length; i++) b[i] = (a[i - 6] ?? a[i]) * 0.1 + (a[i - 3] ?? a[i]) * 0.24 + a[i] * 0.32 + (a[i + 3] ?? a[i]) * 0.24 + (a[i + 6] ?? a[i]) * 0.1;
  for (let i = 0; i < a.length; i++) a[i] = (b[i - 2 * row] ?? b[i]) * 0.1 + (b[i - row] ?? b[i]) * 0.24 + b[i] * 0.32 + (b[i + row] ?? b[i]) * 0.24 + (b[i + 2 * row] ?? b[i]) * 0.1;
  const force = new Float32Array(n), gx = new Float32Array(n), gy = new Float32Array(n);
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1, i = y * W + 1; x < W - 1; x++, i++) {
      for (let c = 0; c < 3; c++) {
        const j = i * 3 + c, u = 2 * (a[j + 3] - a[j - 3]) + a[j + 3 - row] - a[j - 3 - row] + a[j + 3 + row] - a[j - 3 + row], v = 2 * (a[j + row] - a[j - row]) + a[j + row - 3] - a[j - row - 3] + a[j + row + 3] - a[j - row + 3], f = Math.abs(u) + Math.abs(v);
        if (f > force[i]) force[i] = f, gx[i] = u, gy[i] = v;
      }
    }
  }
  const dist = Array.from({ length: WAYS }, () => new Float32Array(n).fill(FAR));
  for (let y = 2; y < H - 2; y++) {
    for (let x = 2, i = y * W + 2; x < W - 2; x++, i++) {
      const f = force[i];
      if (f < 62 || hide[i]) continue;
      const l = Math.hypot(gx[i], gy[i]), ox = Math.round(gx[i] / l), oy = Math.round(gy[i] / l);
      if (force[i + oy * W + ox] > f || force[i - oy * W - ox] >= f) continue;
      const at = ((Math.atan2(gy[i], gx[i]) / Math.PI + 0.5) * WAYS + 2 * WAYS) % WAYS;
      for (let w = 0; w < WAYS; w++) {
        const d = Math.abs(at - w);
        if (Math.min(d, WAYS - d) < 0.7) dist[w][i] = 0;
      }
    }
  }
  const usual = [];
  for (const d of dist) {
    for (let y = 1; y < H; y++) for (let x = 1, i = y * W + 1; x < W - 1; x++, i++) d[i] = Math.min(d[i], d[i - 1] + 1, d[i - W] + 1, d[i - W - 1] + 1.41, d[i - W + 1] + 1.41);
    for (let y = H - 2; y >= 0; y--) for (let x = W - 2, i = y * W + W - 2; x > 0; x--, i--) d[i] = Math.min(d[i], d[i + 1] + 1, d[i + W] + 1, d[i + W + 1] + 1.41, d[i + W - 1] + 1.41);
    const s = [0, 0];
    let m = 0;
    for (let i = 0; i < n; i++) if (!hide[i]) s[0] += near(d[i], 0), s[1] += near(d[i], 1), m++;
    usual.push([s[0] / m, s[1] / m]);
  }
  return { dist, hide, usual };
}
/** How close is close: loosely to begin with, then for good. */
const NEAR = [3, 2].map((k) => Float32Array.from({ length: FAR * 16 + 1 }, (_, i) => Math.exp(-((i / 16 / k) ** 2))));
const near = (d, fine) => NEAR[fine][(d * 16) | 0];

const LINES = { f: 1, m: 1, s: 1, g: 0.8, e: 0.6 };
/** A plan as dots with a way, around its middle. @param {Record<string, string>} shapes @param {{ box: number[] }} info @param {number} [step] in the plan's units */
export function dotsOf(shapes, info, step = 2) {
  const [bx, by, bw, bh] = info.box, cx = bx + bw / 2, cy = by + bh / 2, out = [];
  for (const [kind, weight] of Object.entries(LINES)) {
    for (const line of strokes(shapes[kind] ?? "")) {
      for (let i = 1; i < line.length; i++) {
        const [ax, ay] = line[i - 1], dx = line[i][0] - ax, dy = line[i][1] - ay, l = Math.hypot(dx, dy);
        if (l < 1 || l > 260) continue;
        const n = Math.max(1, Math.floor(l / step));
        for (let j = 0; j < n; j++) {
          const x = ax + (dx * (j + 0.5)) / n, y = ay + (dy * (j + 0.5)) / n;
          // What was drawn around the stage is no part of it.
          if (x > bx - 6 && y > by - 6 && x < bx + bw + 6 && y < by + bh + 6) out.push(x - cx, y - cy, ((Math.atan2(dy, dx) / Math.PI) * WAYS + 2 * WAYS) % WAYS, weight);
        }
      }
    }
  }
  return { d: Float32Array.from(out), cx, cy, bw, bh };
}

/** How well a plan laid at one place holds. @param {ReturnType<typeof linesAbove>} pic @param {Float32Array} d @param {number} turn in quarter turns @param {number} k pixels for one unit @param {number} jump one dot out of so many */
function holds(pic, d, turn, k, u, v, fine, jump) {
  const c = [1, 0, -1, 0][turn] * k, s = [0, 1, 0, -1][turn] * k;
  let sum = 0, all = 0, n = 0;
  for (let i = 0; i < d.length; i += 4 * jump) {
    const x = (c * d[i] - s * d[i + 1] + u) | 0, y = (s * d[i] + c * d[i + 1] + v) | 0;
    if (x < 2 || y < 2 || x >= W - 2 || y >= H - 2) continue;
    const j = y * W + x;
    if (pic.hide[j]) continue;
    const w = Math.round(d[i + 2] + 2 * turn) % WAYS;
    sum += d[i + 3] * (near(pic.dist[w][j], fine) - pic.usual[w][fine]), all += d[i + 3], n++;
  }
  return n * jump < 150 ? -1 : (sum * Math.sqrt(jump)) / Math.sqrt(all);
}
/** The best place for one plan. @returns {{ note: number, turn: number, k: number, u: number, v: number }} */
export function layOver(pic, dots) {
  const { d } = dots, jump = Math.max(1, Math.round(d.length / 4 / 170)), best = [];
  for (let turn = 0; turn < 4; turn++) {
    // The game stands back until the whole stage is there: its size is known, or nearly.
    const full = turn % 2 ? Math.min(W / dots.bh, H / dots.bw) : Math.min(W / dots.bw, H / dots.bh);
    for (let k = full * 0.7; k < full * 1.35; k *= 1.045) {
      for (let u = W / 2 - 36; u <= W / 2 + 36; u += 6) {
        for (let v = H / 2 - 42; v <= H / 2 + 42; v += 6) {
          const note = holds(pic, d, turn, k, u, v, 0, jump);
          if (best.length === 6 && note <= best[5].note) continue;
          best.push({ note, turn, k, u, v }), best.sort((a, b) => b.note - a.note), best.length = Math.min(6, best.length);
        }
      }
    }
  }
  let top = null;
  for (const p of best) {
    p.note = holds(pic, d, p.turn, p.k, p.u, p.v, 1, 1);
    for (let part = 1; part > 0.1; part /= 2) {
      for (let moved = true; moved;) {
        moved = false;
        for (const [what, by] of [["k", 0.016], ["u", 3], ["v", 3]]) {
          for (const way of [-part, part]) {
            const q = { ...p, [what]: p[what] + by * way };
            q.note = holds(pic, d, q.turn, q.k, q.u, q.v, 1, 1);
            if (q.note > p.note + 1e-3) Object.assign(p, q), moved = true;
          }
        }
      }
    }
    if (!top || p.note > top.note) top = p;
  }
  return top;
}
/** From this note on, and this far before the second one, it is that stage. On the real pictures the right one had 20 and 27, the others 14 at most. */
const SURE = 16, AHEAD = 1.25;
/**
 * The stage a picture shows from above.
 * @param {Uint8ClampedArray | Uint8Array} rgba 640 × 360 @param {{ no: number, dots: ReturnType<typeof dotsOf> }[]} plans @param {"start" | "end"} when @param {() => Promise<void>} [rest] lets the page breathe between two plans
 * @returns {Promise<{ no: number, note: number, second: number, turn: number, k: number, u: number, v: number } | null>} null when none holds well enough
 */
export async function stageFromAbove(rgba, plans, when, rest) {
  const pic = linesAbove(rgba, OVER[when]), all = [];
  for (const { no, dots } of plans) all.push({ no, ...layOver(pic, dots) }), await rest?.();
  all.sort((a, b) => b.note - a.note);
  const [a, b] = all;
  return a && a.note >= SURE && a.note >= AHEAD * (b?.note ?? 0) ? { ...a, second: b?.note ?? 0 } : null;
}

/** The views from above of one match, one after the other: far ahead of the others, or seen twice, it is that stage. */
export class Above {
  /** @param {() => Promise<void>} [rest] lets the page breathe between two stages */
  constructor(rest) {
    this.rest = rest;
  }
  said = new Map();
  /** @type {number | null} */
  no = null;
  /** @param {Uint8ClampedArray} px a picture of `W` by `H` @param {{ no: number, dots: ReturnType<typeof dotsOf> }[]} plans @param {"start" | "end"} when */
  async see(px, plans, when) {
    const got = await stageFromAbove(px, plans, when, this.rest);
    if (!got) return this.no;
    const n = (this.said.get(got.no) ?? 0) + (got.note > 1.6 * got.second && got.note > 18 ? 2 : 1);
    this.said.set(got.no, n);
    if (n >= 2) this.no = got.no;
    return this.no;
  }
  /** The only one that was ever said, when nothing better came. */
  get only() {
    return this.no ?? (this.said.size === 1 ? [...this.said.keys()][0] : null);
  }
}
