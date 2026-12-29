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
  /** The video has gone elsewhere: what stood on the picture a moment ago is no longer there. */
  elsewhere() {
    this.feed.elsewhere();
  }
  /**
   * What was seen between `from` and `to`, in seconds from `zero`.
   * @returns {{ gauge: [number, number][], ready: [number, number][], kills: number[] }}
   */
  between(zero, from, to) {
    const rows = this.rows.filter(([t]) => t >= zero + from && t <= zero + to).sort((a, b) => a[0] - b[0]), gauge = [], ready = [];
    rows.forEach(([t, f, r], i) => {
      // One picture alone does not move the needle.
      const v = Math.round(100 * [rows[i - 1]?.[1] ?? f, f, rows[i + 1]?.[1] ?? f].sort((a, b) => a - b)[1]), last = gauge.at(-1), at = round(t - zero);
      if (!last || Math.abs(v - last[1]) >= 3 || i === rows.length - 1) gauge.push([at, v]);
      const s = ready.at(-1);
      if (r && s && at - s[1] <= 1.2) s[1] = at;
      else if (r) ready.push([at, at]);
    });
    return { gauge: gauge.slice(0, 600), ready: ready.filter(([a, b]) => b - a >= 0.4), kills: this.feed.kills.filter((t) => t >= zero + from && t <= zero + to + 0.5).map((t) => round(t - zero)).sort((a, b) => a - b) };
  }
  /** The words of each bar over the same stretch, as they look. @param {number} zero @param {number} from @param {number} to @returns {{ t: number, line: Float32Array | null }[]} */
  words(zero, from, to) {
    return this.feed.kills.flatMap((t, i) => (t >= zero + from && t <= zero + to + 0.5 ? [{ t: round(t - zero), line: this.feed.line(i) }] : [])).sort((a, b) => a.t - b.t);
  }
}

/** The gauge falls back when the player is splatted, on the spot or once they are back: it does not move while they are down. */
const DROP = 8, WITHIN = 9.5;
/** A gauge gets full and an icon turns pale at the same moment; at the top from there on, when it falls right after. */
const TOGETHER = 1.2, TOP = 85, SOON = 4, ALONE = 0.8;
/** How many moments of a list have one of the other near them, each one used once: from `lo` to `hi` seconds after it. */
const met = (list, others, lo, hi) => {
  const left = [...others];
  return list.filter((t) => {
    const q = left.findIndex((d) => t - d >= lo && t - d <= hi);
    return q >= 0 && left.splice(q, 1).length;
  }).length;
};

/**
 * The place of the player whose gauge it is: their icon turns pale when it is full, and it falls back each time they go down. null
 * when nothing tells one from another.
 * @param {{ ready: [number, number][][], down: [number, number][][] }} film the eight places
 * @param {{ ready: [number, number][], gauge: [number, number][] }} own
 * @param {[number, number][]} cover the stretches of the match where the gauge was seen
 */
export function whoseEyes(film, own, cover) {
  const len = (l) => l.reduce((n, [a, b]) => n + b - a, 0), both = (a, b) => a.reduce((n, [x, y]) => n + b.reduce((m, [u, v]) => m + Math.max(0, Math.min(y, v) - Math.max(x, u)), 0), 0);
  const inside = (t) => cover.some(([a, b]) => t >= a && t <= b);
  // The moments it got full: read as such, or its tops.
  const tops = own.gauge.flatMap(([t, v], i, l) => (v >= TOP && (l[i - 1]?.[1] ?? 0) <= v && l[i + 1] && l[i + 1][1] < v && l[i + 1][0] - t < SOON && !own.ready.some(([a, b]) => t > a - 2 && t < b + 3) ? [[t, t]] : []));
  const used = [...own.ready, ...tops], full = used.map(([a]) => a);
  // Falls that are not a special being used: those come from a full gauge, a little at a time or down to nothing.
  const falls = own.gauge.slice(1).flatMap(([t, v], i) => {
    const [t0, v0] = own.gauge[i];
    return v0 - v >= DROP && !((t - t0 < SOON || v < v0 / 4) && used.some(([a, b]) => t > a && t < b + 8)) ? [t] : [];
  }).filter((t, i, l) => !i || t - l[i - 1] > 3);
  const score = film.ready.map((l, k) => {
    const seen = l.flatMap(([a, b]) => cover.flatMap(([x, y]) => (Math.min(b, y) - Math.max(a, x) > 0.3 ? [[Math.max(a, x), Math.min(b, y)]] : []))), c = both(seen, own.ready), all = len(seen) + len(own.ready) - c;
    const down = film.down[k].map(([t]) => t).filter(inside), pale = l.map(([a]) => a).filter(inside), n = falls.length + down.length + full.length + pale.length;
    // Moments say more than how long they last: an icon is crossed out while the gauge stays full on the picture (1.9.7). One alone may be chance.
    const hit = met(falls, down, -1, WITHIN) + met(full, pale, -TOGETHER, TOGETHER), same = n > 1 ? ((2 * hit) / n) * (hit > 1 ? 1 : ALONE) : 0;
    return { k, v: all > 2 ? same * 0.85 + (c / all) * 0.15 : same };
  }).sort((a, b) => b.v - a.v);
  return score[0].v >= 0.45 && score[0].v - score[1].v >= 0.15 ? score[0].k : null;
}

/** How far the fall of a place is from the bar that tells of one, null when it did not go down around then. @param {[number, number][]} falls of that place @param {number} t */
export function fallAt(falls, t) {
  const d = Math.min(9, ...falls.map(([a]) => Math.abs(a + EARLY - t)));
  return d <= NEAR ? d : null;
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
