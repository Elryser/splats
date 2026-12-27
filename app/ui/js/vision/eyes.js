// What the picture tells of the player whose eyes it shows (1.9.5): their special gauge, their splats, and who they are among the
// eight. In a recording of the match it is the player; in a teammate's, or in the game's replay, it is somebody else.
import { Feed } from "./feed.js";
import { readGauge } from "./gauge.js";

const round = (x) => Math.round(x * 10) / 10;
/** The strip shows somebody down a moment before the bar comes in. */
const EARLY = 0.15, NEAR = 1;

export class Eyes {
  constructor() {
    this.feed = new Feed();
    /** @type {[number, number, boolean][]} */
    this.rows = [];
  }
  /** One picture at time `t`: the square of the gauge and the rectangle of the bars (gauge.js, feed.js), RGBA. */
  add(t, gauge, feed) {
    const g = readGauge(gauge);
    if (g) this.rows.push([t, g.fill, g.ready]);
    this.feed.add(t, feed);
  }
  /**
   * What was seen between `from` and `to`, in seconds from `zero`.
   * @returns {{ gauge: [number, number][], ready: [number, number][], kills: number[] }}
   */
  between(zero, from, to) {
    const rows = this.rows.filter(([t]) => t >= zero + from && t <= zero + to), gauge = [], ready = [];
    rows.forEach(([t, f, r], i) => {
      // One picture alone does not move the needle.
      const v = Math.round(100 * [rows[i - 1]?.[1] ?? f, f, rows[i + 1]?.[1] ?? f].sort((a, b) => a - b)[1]), last = gauge.at(-1), at = round(t - zero);
      if (!last || Math.abs(v - last[1]) >= 3 || i === rows.length - 1) gauge.push([at, v]);
      const s = ready.at(-1);
      if (r && s && at - s[1] <= 1.2) s[1] = at;
      else if (r) ready.push([at, at]);
    });
    return { gauge: gauge.slice(0, 600), ready: ready.filter(([a, b]) => b - a >= 0.4), kills: this.feed.kills.filter((t) => t >= zero + from && t <= zero + to + 0.5).map((t) => round(t - zero)) };
  }
}

/**
 * The place whose icon turns pale when the gauge is full, or null when nothing tells one from another.
 * @param {[number, number][][]} ready of the eight places @param {[number, number][]} own of the gauge
 */
export function whoseEyes(ready, own) {
  if (own.reduce((n, [a, b]) => n + b - a, 0) < 2) return null;
  const len = (l) => l.reduce((n, [a, b]) => n + b - a, 0), both = (a, b) => a.reduce((n, [x, y]) => n + b.reduce((m, [u, v]) => m + Math.max(0, Math.min(y, v) - Math.max(x, u)), 0), 0);
  const score = ready.map((l, k) => {
    const c = both(l, own);
    return { k, v: c / Math.max(0.1, len(l) + len(own) - c) };
  }).sort((a, b) => b.v - a.v);
  return score[0].v >= 0.45 && score[0].v - score[1].v >= 0.2 ? score[0].k : null;
}

/**
 * Who went down at each splat: the fall of the other side closest to it, each fall used once.
 * @param {number[]} kills @param {[number, number][][]} down of the eight places @param {number} side the splatter's
 * @returns {[number, number | null][]}
 */
export function victims(kills, down, side) {
  const falls = [0, 1, 2, 3].flatMap((i) => down[(1 - side) * 4 + i].map(([t]) => ({ t, k: (1 - side) * 4 + i, taken: false })));
  const pairs = kills.flatMap((t, i) => falls.map((f) => ({ i, f, d: Math.abs(f.t + EARLY - t) }))).filter((p) => p.d <= NEAR).sort((a, b) => a.d - b.d);
  /** @type {[number, number | null][]} */
  const out = kills.map((t) => [t, null]);
  for (const p of pairs) {
    if (p.f.taken || out[p.i][1] !== null) continue;
    p.f.taken = true;
    out[p.i][1] = p.f.k;
  }
  return out;
}
