// Following a match picture after picture (1.9.5). The clock is the backbone: what it shows plus the time that passes always gives
// the same sum, so a picture that does not fit (the map is open, a loading screen, something over the strip) is simply not used.
// Times are in seconds from the moment the clock shows 0:00: -300 at the start of a ranked match, above 0 in overtime.
import { CLAMS, iconAt, readClock, readCount, readIcons, SPACINGS, spacingScores, STRIP } from "./hud.js";
import { hasRail, readFlag } from "./rail.js";

/** A clock read less surely than this is not a clock. */
const SURE = 0.75;
/** Splatted for less than this, or back for less than that, is a picture badly read: nobody comes back that fast. */
const MIN_DOWN = 2, MIN_UP = 1;
/** How far from the team's ink towards white the body of an icon is while the special is ready. */
const PALE = 0.12;
/** Without the strip for this long, the match is over. */
const LOST = 12;
/** Pictures before the two inks are known, and how often they are looked at again. */
const INKS = 24, AGAIN = 120;
/** The kinds of counter: two boxes, the same a little higher, the line with its two flags, none. */
export const KINDS = { zones: "box", clams: "clams", tower: "rail", rainmaker: "rail", turf: "none" };
export const ICON = 32;

const median = (list) => {
  const a = [...list].sort((x, y) => x - y);
  return a.length ? a[a.length >> 1] : 0;
};
const r1 = (x) => Math.round(x * 10) / 10;

export class Tracker {
  /** `rule`: the mode when it is known; the counters say which kind it is otherwise. `lost`, `least`: for pictures taken far apart. @param {{ onMatch?: (film: any, m?: any) => void, rule?: string | null, lost?: number, least?: number }} [o] */
  constructor({ onMatch, rule = null, lost = LOST, least = 12 } = {}) {
    this.onMatch = onMatch ?? (() => {});
    this.lost = lost;
    this.least = least;
    this.kind = KINDS[rule] ?? null;
    this.ema = new Float32Array(SPACINGS.length);
    this.cur = null;
    this.odd = [];
    this.now = null;
  }

  /** The two counters, each with what is left, how sure it is and whether that side scores. */
  counts(px, rail, icons, m) {
    const kind = this.kind ?? null, votes = m?.votes ?? {};
    if (kind === "none") return [null, null];
    if (rail && (kind === "rail" || (kind === null && hasRail(rail)))) {
      if (!hasRail(rail)) return [null, null];
      votes.rail = (votes.rail ?? 0) + 1;
      return [0, 1].map((s) => {
        const ink = m?.inks?.[s] ?? frameInk(icons, s), f = ink && readFlag(rail, s, ink);
        return f ? { n: f.n, sure: f.sure, hold: null } : null;
      });
    }
    const at = (up) => [readCount(px, 0, up), readCount(px, 1, up)], sure = (l) => l.reduce((n, c) => n + (c?.sure ?? 0), 0);
    if (kind) return at(kind === "clams" ? CLAMS : 0);
    // Which of the two heights: what most pictures say so far.
    const low = at(0), high = at(CLAMS), a = sure(low), b = sure(high);
    if (Math.max(a, b) > 1.75) votes[a >= b ? "box" : "clams"] = (votes[a >= b ? "box" : "clams"] ?? 0) + 1;
    return (votes.clams ?? 0) > (votes.box ?? 0) ? high : low;
  }

  /**
   * One picture of the strip (RGBA, 800 x 140) at time `t`, in seconds, and the part under it (rail.js) for the modes with a line.
   * Returns what it shows, or null. @param {number} t @param {ArrayLike<number>} px @param {ArrayLike<number> | null} [rail]
   */
  add(t, px, rail = null) {
    const scores = spacingScores(px);
    for (let j = 0; j < scores.length; j++) this.ema[j] = this.ema[j] * 0.72 + scores[j];
    const spacing = SPACINGS[this.ema.indexOf(Math.max(...this.ema))];
    const clock = readClock(px), icons = readIcons(px, spacing);
    if (!clock || clock.sure < SURE) {
      // In overtime a word takes the place of the clock, and the end of a match may hide it: the eight icons are enough then.
      if (this.cur?.running && t - this.cur.last < 4 && t > this.cur.zero - 45 && this.same(icons, this.cur)) return this.keep(t, px, rail, icons, spacing, null);
      if (this.cur && t - this.cur.last > this.lost) this.end();
      this.now = null;
      return null;
    }
    const hud = { clock };
    const zero = t + hud.clock.sec + 0.5, m = this.cur;
    // 0:00 stays on screen in overtime: the sum moves on, and it is still the same match.
    const over = m && hud.clock.sec === 0 && t > m.zero - 1.5 && t - m.last < this.lost;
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
    const cur = this.cur ??= { zero, zeros: [], first: t, last: t, top: hud.clock.sec, running: false, rows: [], inks: null, votes: {}, art: Array.from({ length: 8 }, () => ({ n: 0, at: -9, sum: new Float32Array(ICON * ICON * 3) })) };
    if (hud.clock.sec < cur.top) cur.running = true;
    if (cur.running && !over && cur.zeros.length < 400) {
      cur.zeros.push(zero);
      if (cur.zeros.length % 10 === 1 || cur.zeros.length < 12) cur.zero = median(cur.zeros);
    }
    return this.keep(t, px, rail, icons, spacing, over ? null : hud.clock.sec);
  }

  /** The eight icons are those of this match: each one grey, or in its team's ink, or paler. */
  same(icons, m) {
    if (!m.inks?.[0] || !m.inks[1]) return false;
    let fit = 0, up = 0;
    icons.forEach((i, k) => {
      const ink = m.inks[k < 4 ? 0 : 1], d = ink.map((v) => 255 - v), dd = d.reduce((x, v) => x + v * v, 1);
      if (i.dead > 0.45) return void fit++;
      const p = i.ink.reduce((x, v, q) => x + (v - ink[q]) * d[q], 0) / dd, off = Math.hypot(...i.ink.map((v, q) => v - ink[q] - p * d[q]));
      if (p > -0.2 && p < 0.9 && off < 46) {
        fit++;
        up++;
      }
    });
    return fit >= 7 && up >= 1;
  }

  /** A picture that belongs to the match: what it shows is written down. `sec`: the clock, null in overtime. */
  keep(t, px, rail, icons, spacing, sec) {
    const cur = this.cur, counts = this.counts(px, rail, icons, cur), over = sec === null;
    cur.last = t;
    const row = { t, dead: icons.map((i) => i.dead), ink: icons.map((i) => i.ink), n: counts.map((c) => (c && c.sure > 0.5 ? c.n : -1)), sure: counts.map((c) => c?.sure ?? 0), hold: counts.map((c) => (c ? c.hold : null)) };
    cur.rows.push(row);
    if (cur.rows.length === INKS || cur.rows.length % AGAIN === 0) cur.inks = [inkOf(cur.rows, [0, 1, 2, 3]), inkOf(cur.rows, [4, 5, 6, 7])];
    for (let k = 0; k < 8; k++) if (row.dead[k] < -0.5 && t - cur.art[k].at > 0.45 && cur.art[k].n < 60) addArt(cur.art[k], px, k, spacing, t);
    this.now = { t, sec: sec ?? Math.max(0, Math.round(cur.zero - t - 0.5)), zero: cur.zero, over: over && t > cur.zero - 1.5, running: cur.running, down: row.dead.map((v) => v > 0.45), counts: row.n, hold: row.hold };
    return this.now;
  }

  /** Nothing more is coming, or the match is over. Gives the match to onMatch and returns it. */
  end() {
    const m = this.cur;
    this.cur = null;
    this.now = null;
    this.odd = [];
    this.ema.fill(0);
    if (!m || m.rows.length < this.least || !m.running) return null;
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

/** A side's ink on one picture: the least pale of those alive. */
function frameInk(icons, side) {
  const pale = (c) => Math.min(...c) / Math.max(...c, 1), l = icons.slice(side * 4, side * 4 + 4).filter((i) => i.dead < -0.1).map((i) => i.ink);
  return l.length ? l.reduce((a, b) => (pale(b) < pale(a) ? b : a)) : null;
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
    zero: z, from: r1(rows[0].t - z), to: r1(end - z), top: m.top, down, ready, counts, hold, blind, ink: inks, kind: Object.entries(m.votes ?? {}).filter(([, n]) => n >= rows.length * 0.2).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
    art: m.art.map((a) => (a.n >= 3 ? { n: a.n, px: Uint8ClampedArray.from(a.sum, (v) => v / a.n) } : null)),
  };
}
