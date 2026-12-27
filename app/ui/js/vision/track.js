// Following a match picture after picture (1.9.5). The clock is the backbone: what it shows plus the time that passes always gives
// the same sum, so a picture that does not fit (the map is open, a loading screen, something over the strip) is simply not used.
// Times are in seconds from the moment the clock shows 0:00: -300 at the start of a ranked match, above 0 in overtime.
import { iconAt, readHud, SPACINGS, spacingScores, STRIP } from "./hud.js";

/** A clock read less surely than this is not a clock. */
const SURE = 0.75;
/** Splatted for less than this, or back for less than that, is a picture badly read: nobody comes back that fast. */
const MIN_DOWN = 2, MIN_UP = 1;
/** How far from the team's ink towards white the body of an icon is while the special is ready. */
const PALE = 0.12;
/** Without the strip for this long, the match is over. */
const LOST = 12;
export const ICON = 32;

const median = (list) => {
  const a = [...list].sort((x, y) => x - y);
  return a.length ? a[a.length >> 1] : 0;
};
const r1 = (x) => Math.round(x * 10) / 10;

export class Tracker {
  constructor({ onMatch } = {}) {
    this.onMatch = onMatch ?? (() => {});
    this.ema = new Float32Array(SPACINGS.length);
    this.cur = null;
    this.odd = [];
    this.now = null;
  }

  /** One picture of the strip (RGBA, 800 x 140) at time `t`, in seconds. Returns what it shows, or null. */
  add(t, px) {
    const scores = spacingScores(px);
    for (let j = 0; j < scores.length; j++) this.ema[j] = this.ema[j] * 0.72 + scores[j];
    const spacing = SPACINGS[this.ema.indexOf(Math.max(...this.ema))];
    const hud = readHud(px, spacing);
    if (!hud || hud.clock.sure < SURE) {
      if (this.cur && t - this.cur.last > LOST) this.end();
      this.now = null;
      return null;
    }
    const zero = t + hud.clock.sec + 0.5, m = this.cur;
    // 0:00 stays on screen in overtime: the sum moves on, and it is still the same match.
    const over = m && hud.clock.sec === 0 && t > m.zero - 1.5 && t - m.last < LOST;
    if (m && !over && Math.abs(zero - m.zero) > 2.2) {
      // The clock stands still before the start; otherwise three pictures that agree with each other make another match.
      if (hud.clock.sec === m.top && !m.running) m.zero = zero;
      else {
        this.odd = [...this.odd.filter((o) => Math.abs(o.zero - zero) < 1.3 && t - o.t < 4), { zero, t }];
        if (this.odd.length < 3) return this.now;
        this.end();
      }
    }
    this.odd = [];
    const cur = this.cur ??= { zero, zeros: [], first: t, last: t, top: hud.clock.sec, running: false, rows: [], art: Array.from({ length: 8 }, () => ({ n: 0, at: -9, sum: new Float32Array(ICON * ICON * 3) })) };
    if (hud.clock.sec < cur.top) cur.running = true;
    if (cur.running && !over && cur.zeros.length < 400) {
      cur.zeros.push(zero);
      if (cur.zeros.length % 10 === 1 || cur.zeros.length < 12) cur.zero = median(cur.zeros);
    }
    cur.last = t;
    const row = { t, dead: hud.icons.map((i) => i.dead), ink: hud.icons.map((i) => i.ink), n: hud.counts.map((c) => (c && c.sure > 0.5 ? c.n : -1)), sure: hud.counts.map((c) => c?.sure ?? 0), hold: hud.counts.map((c) => (c ? c.hold : null)) };
    cur.rows.push(row);
    for (let k = 0; k < 8; k++) if (row.dead[k] < -0.5 && t - cur.art[k].at > 0.45 && cur.art[k].n < 60) addArt(cur.art[k], px, k, spacing, t);
    this.now = { t, sec: hud.clock.sec, zero: cur.zero, over: !!over, running: cur.running, down: row.dead.map((v) => v > 0.45), counts: row.n, hold: row.hold };
    return this.now;
  }

  /** Nothing more is coming, or the match is over. Gives the match to onMatch and returns it. */
  end() {
    const m = this.cur;
    this.cur = null;
    this.now = null;
    this.odd = [];
    this.ema.fill(0);
    if (!m || m.rows.length < 12 || !m.running) return null;
    const film = finish(m);
    this.onMatch(film, m);
    return film;
  }
}

/** The icon of a player at rest, brought to the same size whatever the spacing, added to the ones before. */
function addArt(a, px, slot, spacing, t) {
  const { x, s } = iconAt(slot, spacing), half = 0.52 * s, bottom = 74 - (64 - s) * 0.25, W = STRIP.w;
  for (let j = 0, q = 0; j < ICON; j++) {
    const y = Math.min(Math.max(bottom - s + ((j + 0.5) / ICON) * s - 0.5, 0), STRIP.h - 2), yi = Math.floor(y), fy = y - yi;
    for (let i = 0; i < ICON; i++, q += 3) {
      const u = x - half + ((i + 0.5) / ICON) * 2 * half - 0.5, xi = Math.floor(u), fx = u - xi, p = (yi * W + xi) * 4;
      for (let c = 0; c < 3; c++) {
        a.sum[q + c] += (px[p + c] * (1 - fx) + px[p + 4 + c] * fx) * (1 - fy) + (px[p + W * 4 + c] * (1 - fx) + px[p + W * 4 + 4 + c] * fx) * fy;
      }
    }
  }
  a.n++;
  a.at = t;
}

/** Stretches of time where `on` holds, from the pictures: short holes are filled, short stretches dropped. */
function stretches(rows, on, { hole, least }) {
  const out = [];
  let from = null, last = null;
  for (const r of rows) {
    if (on(r)) {
      from ??= r.t;
      last = r.t;
    } else if (from !== null && r.t - last > hole) {
      out.push([from, last]);
      from = null;
    }
  }
  if (from !== null) out.push([from, last]);
  return out.filter(([a, b]) => b - a >= least);
}

/** The team's own ink: the least pale of what its icons show. */
function inkOf(rows, slots) {
  const seen = [];
  for (const r of rows) for (const k of slots) if (r.dead[k] < -0.1) seen.push(r.ink[k]);
  if (!seen.length) return null;
  const pale = (c) => Math.min(...c) / Math.max(...c, 1), lo = seen.map(pale).sort((a, b) => a - b)[Math.floor(seen.length * 0.03)];
  const own = seen.filter((c) => pale(c) <= lo + 0.06);
  return [0, 1, 2].map((i) => median(own.map((c) => c[i])));
}

/** A counter only goes down: of all the ways to read it over the match, the one the pictures support best. */
export function descent(points) {
  const seen = points.filter((p) => p.n >= 0);
  if (seen.length < 8) return null;
  const N = 101, back = [];
  let cost = new Float64Array(N).fill(0);
  const step = (p) => {
    const c = new Float64Array(N).fill(3.2);
    c[p.n] = -Math.log(Math.max(p.sure, 0.05));
    return c;
  };
  cost = step(seen[0]);
  for (let i = 1; i < seen.length; i++) {
    const c = step(seen[i]), next = new Float64Array(N), from = new Uint8Array(N);
    // best[v]: the cheapest higher number to come down from
    let bestV = -1, bestC = Infinity;
    for (let v = N - 1; v >= 0; v--) {
      const drop = bestC + 1.6 - 0.03 * v;
      if (drop < cost[v]) {
        next[v] = drop + c[v];
        from[v] = bestV;
      } else {
        next[v] = cost[v] + c[v];
        from[v] = v;
      }
      if (cost[v] + 0.03 * v < bestC) {
        bestC = cost[v] + 0.03 * v;
        bestV = v;
      }
    }
    back.push(from);
    cost = next;
  }
  let v = cost.indexOf(Math.min(...cost));
  const path = [v];
  for (let i = back.length - 1; i >= 0; i--) path.push(v = back[i][v]);
  path.reverse();
  const out = [];
  let right = 0;
  seen.forEach((p, i) => {
    if (p.n === path[i]) right++;
    if (!out.length || out.at(-1)[1] !== path[i]) out.push([p.t, path[i]]);
  });
  return right / seen.length > 0.6 ? out : null;
}

/** From the pictures of a match to its film: who was down and when, whose special was ready, the counters, what was not seen. */
export function finish(m) {
  const rows = m.rows, z = m.zero, at = ([a, b]) => [r1(a - z), r1(b - z)], end = rows.at(-1).t;
  const pace = median(rows.slice(1).map((r, i) => r.t - rows[i].t));
  const inks = [inkOf(rows, [0, 1, 2, 3]), inkOf(rows, [4, 5, 6, 7])];
  const down = [], ready = [];
  for (let k = 0; k < 8; k++) {
    const ink = inks[k < 4 ? 0 : 1];
    // Down until the picture where the player is back.
    const raw = stretches(rows, (r) => r.dead[k] > 0.45, { hole: MIN_UP, least: 0 }).map(([a, b]) => [a, Math.min(b + pace, end)]);
    down.push(raw.filter(([a, b]) => b - a >= MIN_DOWN || b >= end - 0.01 || a <= rows[0].t + 0.01).map(at));
    if (!ink) {
      ready.push([]);
      continue;
    }
    const d = ink.map((v) => 255 - v), dd = d.reduce((x, v) => x + v * v, 0);
    const pale = (r) => r.dead[k] <= 0.45 && r.ink[k].reduce((x, v, i) => x + (v - ink[i]) * d[i], 0) / dd > PALE;
    ready.push(stretches(rows, pale, { hole: 1.6, least: 0.8 }).map(([a, b]) => at([a, Math.min(b + pace, end)])));
  }
  const counts = [0, 1].map((q) => descent(rows.map((r) => ({ t: r.t, n: r.n[q], sure: r.sure[q] })))?.map(([t, n]) => [r1(t - z), n]) ?? null);
  const hold = [0, 1].map((q) => (counts[q] ? stretches(rows, (r) => r.hold[q] === true, { hole: 1, least: 0.6 }).map(([a, b]) => at([a, Math.min(b + pace, end)])) : []));
  const blind = rows.slice(1).flatMap((r, i) => (r.t - rows[i].t > Math.max(1.5, pace * 4) ? [at([rows[i].t, r.t])] : []));
  return {
    zero: z, from: r1(rows[0].t - z), to: r1(end - z), top: m.top, down, ready, counts, hold, blind, ink: inks,
    art: m.art.map((a) => (a.n >= 3 ? { n: a.n, px: Uint8ClampedArray.from(a.sum, (v) => v / a.n) } : null)),
  };
}
