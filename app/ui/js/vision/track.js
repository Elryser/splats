// Following a match picture after picture (1.9.5). The clock is the backbone: what it shows plus the time that passes always gives
// the same sum, so a picture that does not fit (the map is open, a loading screen, something over the strip) is simply not used.
// Times are in seconds from the moment the clock shows 0:00: -300 at the start of a ranked match, above 0 in overtime.
import { whoseMap, woven } from "./crossed.js";
import { between, CLAMS, iconAt, onIcon, readClock, readCount, readIcons, SPACINGS, spacingScores, STOPS, STRIP } from "./hud.js";
import { hasGoal, hasRail, readFlag, readMarker } from "./rail.js";
import { readCharge } from "./charge.js";
import { Under } from "./under.js";

/** A clock read less surely than this is not a clock. */
const SURE = 0.75;
/** Splatted for less than this, or back for less than that, is a picture badly read: nobody comes back that fast. */
const MIN_DOWN = 2, MIN_UP = 1, SEEN_DOWN = 0.5, UNSEEN = 1.5, BACK = 8;
/** How far from the team's ink towards white the head of an icon is while the special is ready (1.9.7): from here on; hardly at all the rest of the time. */
export const PALE = 0.25;
/** The palest it gets, on several pictures; and on a single one, for a special thrown the moment it is ready. */
const SURELY = 0.3;
export const SHINES = 0.4;
/** A weapon that covers a part of the head shows its own colour there: that part is clear up to this much away from the ink, and never counted as whiter than the second. */
const CLEAR = 0.07, WHITE = 0.2;
/** The body of the icon turns pale as well, by this much; when it does not, a weapon hides it, or the head is something behind the strip while it moves. */
const FOLLOWS = 0.08, ALONE = 0.6;
/** It goes on shining over that many seconds, over more when nobody saw the icon meanwhile (the map was open); not in the first seconds of a match; four of them at
 * once, this close, are a flash of the whole picture; and the white of a death is shorter than the last. */
const DIMS = 1.6, HIDDEN = 12, NONE_YET = 5, TOGETHER = 0.25, WHITENS = 0.3;
/** Without the strip for this long, the match is over. */
const LOST = 12;
/** In overtime the map may stay open for a while: up to this long, the same weapons at the same places are the same match (1.9.7); below that score nothing
 * on the picture looks like the strip. */
const LATE = 60, SAME = 0.65, STRIPE = 70;
/** How much better than the usual one a layout has to fit a picture to be its own; from how much of the best one on it could be the right one as well. */
const SLIDES = 1.12, FITS = 0.9;
/** Pictures before the two inks are known, and how often they are looked at again. */
const INKS = 24, AGAIN = 120;
/** The same for what each head shows when nothing shines (1.9.7). */
const HEADS = [8, INKS, 60];
/** How much closer to the colours of the other side the icons must be before the strip is said to have turned, and how many of them have to be seen (1.9.8): in the flash at the end of a match, or with a team wiped
 * out, one or two odd icons say nothing. */
const TURNED = 14, FEW_UP = 3;
/** Between two looks at the numbers of the special gauges, how long one stays true, and how fast a gauge fills at most, per second. */
const CHARGE = 0.45, KEPT = 1.6, FILLS = 14;
/** How much more gold than usual an icon shows when its player carries the Rainmaker or the power clam: it takes the place of the weapon. */
const GOLD = 0.28;
/** The kinds of counter: two boxes, the same a little higher, the line with its two flags, none. */
export const KINDS = { zones: "box", clams: "clams", tower: "rail", rainmaker: "rail", turf: "none", none: "none" };
/** How many pictures have been added up each time what hangs under the clock is looked at; without an answer after that many, the counters read say what they can. */
const LOOKS = [4, 6, 9, 13, 20], UNTOLD = 90;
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

  /** The two counters, the one on the left first, each with what is left, how sure it is and whether that side has the objective; `mark`: where
   * the tower or the Rainmaker is. @returns {any} */
  counts(px, rail, icons, m) {
    const kind = this.kind ?? KINDS[m?.mode] ?? null, votes = m?.votes ?? {};
    if (kind === "none") return [null, null];
    // Once the boxes have been read for a while, a fence behind the strip is not taken for the line.
    const boxes = Math.max(votes.box ?? 0, votes.clams ?? 0);
    if (rail && (kind === "rail" || (kind === null && boxes < 20 + 2 * (votes.rail ?? 0))) && (hasRail(rail) || kind === "rail")) {
      if (!hasRail(rail)) return [null, null];
      votes.rail = (votes.rail ?? 0) + 1;
      if (votes.rail % 8 === 1 && hasGoal(rail)) votes.goal = (votes.goal ?? 0) + 8;
      const inks = [0, 1].map((s) => m?.inks?.[m.turned ? 1 - s : s] ?? frameInk(icons, s)), mark = readMarker(rail, inks);
      return Object.assign([0, 1].map((s) => {
        const f = inks[s] && readFlag(rail, s, inks[s], m?.flags?.[m.turned ? 1 - s : s] ?? null);
        return f ? { n: f.n, sure: f.sure, far: f.far, hold: mark ? mark.side === s : null } : null;
      }), { mark: mark?.at ?? null });
    }
    // The line, but something is over it: it is not two boxes for all that.
    if (kind === null && (votes.rail ?? 0) > 8 + 2 * boxes) return [null, null];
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
    // The icons slide when a side takes the upper hand: this picture alone places them then, for the others are late (1.9.7). Only with a clock: without one it may show no icon at all.
    const clock = readClock(px), now = scores.indexOf(Math.max(...scores)), late = this.ema.indexOf(Math.max(...this.ema));
    let spacing = SPACINGS[clock && clock.sure >= SURE && scores[now] > scores[late] * SLIDES ? now : late], icons = readIcons(px, spacing);
    const was = this.cur?.running ? this.cur.spacing : undefined;
    // What hangs under the icons, clams above all, hides their sides (1.9.7): of two ways to place them that fit the picture as well, the one that shows the weapons of the match.
    if (was !== undefined && between(was, spacing) > 0.9 && scores[SPACINGS.indexOf(was)] > scores[now] * FITS) {
      const there = readIcons(px, was), a = this.guns(px, icons, spacing), b = this.guns(px, there, was);
      if (b && (!a || b.mid > a.mid + 0.04)) {
        spacing = was;
        icons = there;
      }
    }
    if (!clock || clock.sure < SURE) {
      // In overtime a word takes the place of the clock, and the end of a match may hide it: the eight icons are enough then.
      const m = this.cur, since = m ? t - m.last : 1e9;
      if (m?.running && t > m.zero - 45 && since < LATE && ((since < 4 && this.same(icons, m)) || (Math.max(...scores) > STRIPE && (this.guns(px, icons, spacing)?.mid ?? 0) > SAME))) return this.keep(t, px, rail, icons, spacing, null);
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
    const cur = this.cur ??= { zero, zeros: [], last: t, top: hud.clock.sec, running: false, rows: [], inks: null, votes: {}, art: noArt(), veiled: noArt(), dim: noArt() };
    if (hud.clock.sec < cur.top) cur.running = true;
    if (cur.running && !over && cur.zeros.length < 400) {
      cur.zeros.push(zero);
      if (cur.zeros.length % 10 === 1 || cur.zeros.length < 12) cur.zero = median(cur.zeros);
    }
    return this.keep(t, px, rail, icons, spacing, over ? null : hud.clock.sec);
  }

  /** The eight icons are those of this match: each one grey, or in its team's ink, or paler; whichever side the camera is on. */
  same(icons, m) {
    if (!m.inks?.[0] || !m.inks[1]) return false;
    return [0, 1].some((turn) => {
      let fit = 0, up = 0;
      icons.forEach((i, k) => {
        if (i.dead > 0.45) return void fit++;
        const { p, off } = toInk(i.ink, m.inks[k < 4 ? turn : 1 - turn]);
        if (p > -0.2 && p < 0.9 && off < 46) {
          fit++;
          up++;
        }
      });
      return fit >= 7 && up >= 1;
    });
  }

  /** Both sides wear inks that are not those of the match, whichever is on the left. @param {any[]} icons @param {any} m */
  otherInks(icons, m) {
    const now = [frameInk(icons, 0), frameInk(icons, 1)];
    return !!now[0] && !!now[1] && !!m.inks?.[0] && !!m.inks[1] && [0, 1].every((turn) => now.some((c, s) => toInk(c, m.inks[turn ? 1 - s : s]).off > 60));
  }
  /**
   * How much the icons of a picture are those of the match (1.9.7), whichever side is on the left: the same weapons at the same places. The two teams of
   * the next match may wear the same inks, never hold the same eight weapons. null while too few of them can be seen. @param {ArrayLike<number>} px @param {any[]} icons
   * @returns {{ mid: number, low: number } | null} `mid`: the middle one; `low`: the ones that look the least like theirs, for one of the two teams may stay
   */
  guns(px, icons, spacing) {
    const m = this.cur, up = icons.map((i, k) => (i.dead > -0.1 ? null : one(px, k, spacing)));
    if (!m || up.filter(Boolean).length < 3) return null;
    const of = (turn) => {
      const l = up.flatMap((a, k) => {
        const p = turn ? (k + 4) % 8 : k, b = artOf(m, p, 2);
        return a && b.n >= 2 ? [likePictures(a, b.sum)] : [];
      }).sort((x, y) => x - y);
      return l.length < 3 ? null : { mid: l[l.length >> 1], low: l[Math.floor(l.length * 0.3)] };
    };
    const a = of(!!m.turned), b = of(!m.turned);
    return a === null ? b : b === null || a.mid >= b.mid ? a : b;
  }

  /**
   * Whether the sides have changed places: the side of the player whose eyes the picture shows is always on the left, and whoever watches a
   * replay or a private battle goes from one player to another. The inks tell. @param {any[]} icons @param {any} m
   */
  turn(icons, m) {
    m.hues ??= [null, null];
    if (!m.hues[0] || !m.hues[1]) {
      const a = frameInk(icons, 0), b = frameInk(icons, 1);
      if (a && b) m.hues = [a, b];
    }
    const [a, b] = m.inks?.[0] && m.inks[1] ? m.inks : m.hues;
    if (!a || !b) return m.turned = false;
    let gap = 0, n = 0;
    icons.forEach((i, k) => {
      if (i.dead > -0.1) return;
      const far = (ink) => {
        const { p, off } = toInk(i.ink, ink);
        return off + Math.max(0, -0.15 - p, p - 0.9) * 200;
      };
      gap += (far(a) - far(b)) * (k < 4 ? 1 : -1);
      n++;
    });
    if (n >= FEW_UP && Math.abs(gap) / n > TURNED) {
      if (!!m.turned !== gap > 0) m.turns = (m.turns ?? 0) + 1;
      m.turned = gap > 0;
    }
    return !!m.turned;
  }

  /** What one picture of the match shows, each side at its own places whichever way the strip is turned. */
  row(t, px, rail, icons, spacing) {
    const cur = this.cur, turned = this.turn(icons, cur), seen = this.counts(px, rail, icons, cur), at = seen.mark ?? null;
    // From here on each side has its own places, 0 to 3 and 4 to 7, whichever way the strip is turned.
    const place = (k) => (turned ? (k + 4) % 8 : k), mine = icons.map((_, k) => icons[place(k)]), counts = turned ? [seen[1], seen[0]] : seen;
    const row = { t, dead: mine.map((i) => i.dead), ink: mine.map((i) => i.ink), tip: mine.map((i) => i.tip), top: mine.map((i) => i.top), n: counts.map((c) => (c && c.sure > 0.5 ? c.n : -1)), sure: counts.map((c) => c?.sure ?? 0), hold: counts.map((c) => (c ? c.hold : null)), at: at === null ? null : turned ? -at : at, bear: null, charge: null };
    cur.falls ??= [new Falling(), new Falling()];
    row.shown = row.n.map((n, q) => cur.falls[q].add(n, row.sure[q], t));
    // Where a flag stands once its number is believed: looked for there first the next time.
    if (seen.mark !== undefined) counts.forEach((c, q) => c && c.n < 100 && c.sure > 0.8 && c.n === row.shown[q] && ((cur.flags ??= [null, null])[q] = { n: c.n, far: c.far }));
    if (rail && this.kind !== "none") row.bear = this.bearer(px, spacing, row, cur, place);
    if (t - (cur.charged ?? -9) > CHARGE || t < cur.charged) {
      cur.charged = t;
      row.charge = this.charges(px, spacing, row, cur, place);
    }
    return { row, turned, place };
  }
  /** The same, as the pages want it. */
  told(row, turned, sec) {
    const cur = this.cur, t = row.t, over = sec === null;
    return { t, sec: sec ?? Math.max(0, Math.round(cur.zero - t - 0.5)), zero: cur.zero, over: over && t > cur.zero - 1.5, running: cur.running, down: row.dead.map((v) => v > 0.45), shine: row.dead.map((_, k) => shineOf(row, k, cur.heads)), counts: row.shown, hold: row.hold, at: row.at, bear: row.bear, turned };
  }
  /** Whether that moment of the match was read already (1.9.7): not when it lies before all of it, or in a hole. @param {number} t */
  had(t) {
    const rows = this.cur?.rows ?? [], i = placeIn(rows, t), a = rows[i - 1]?.t ?? -1e9, b = rows[i]?.t ?? 1e9;
    return t - a < 0.05 || b - t < 0.05 || b - a < HOLE;
  }
  /** The video has just gone elsewhere in the match: the counters are not those of a moment ago. */
  moved(t) {
    const m = this.cur, far = t - (m.at ?? t);
    m.at = t;
    if (far < -1 || far > 5) m.falls = [new Falling(), new Falling()];
  }
  /** A picture that belongs to the match: what it shows is written down, at its place. `sec`: the clock, null in overtime. */
  keep(t, px, rail, icons, spacing, sec) {
    this.moved(t);
    const cur = this.cur, { row, turned, place } = this.row(t, px, rail, icons, spacing);
    cur.last = t;
    cur.spacing = spacing;
    if (this.kind === null) this.mode(cur, t, px, rail);
    if (t >= (cur.rows.at(-1)?.t ?? -1e9)) cur.rows.push(row);
    else cur.rows.splice(placeIn(cur.rows, t), 0, row);
    // Opened in the middle, then put back to its start.
    if (sec !== null && sec > cur.top) cur.top = sec;
    if (cur.rows.length === INKS || cur.rows.length % AGAIN === 0) cur.inks = [inkOf(cur.rows, [0, 1, 2, 3]), inkOf(cur.rows, [4, 5, 6, 7])];
    if (HEADS.includes(cur.rows.length) || cur.rows.length % AGAIN === 0) cur.heads = headsOf(cur.rows);
    // The first three pictures of each weapon as soon as they come: it is known within a second or two (1.9.7).
    for (let k = 0; k < 8; k++) {
      const clear = row.dead[k] < -0.5, veiled = !clear && this.veiled(row, k), a = (clear ? cur.art : veiled ? cur.veiled : cur.dim)[k];
      if (a.n < 60 && Math.abs(t - a.at) > (a.n < 3 ? 0.18 : 0.45) && row.bear !== k && (clear || veiled || this.dim(row, k))) addArt(a, px, place(k), spacing, t);
    }
    return this.now = this.told(row, turned, sec);
  }
  /** The mode, as what hangs under the clock adds up (1.9.8): it is told once two looks agree, then looked at again all along. @param {any} cur */
  mode(cur, t, px, rail) {
    const u = cur.under ??= new Under(), told = !!cur.mode && cur.mode === cur.maybe;
    // Once it is known, a picture per second is enough.
    if (!u.add(t, px, rail, told ? 1 : undefined) || !(told ? u.n === LOOKS.at(-1) : LOOKS.includes(u.n))) return;
    const { mode, fit } = u.say();
    if (mode && mode === cur.maybe) cur.mode = mode;
    cur.maybe = mode;
    cur.fit = fit;
    if (told || u.n === LOOKS.at(-1)) cur.under = null;
  }
  /** A weapon that covers its icon hides the ink (1.9.7): its player is up all the same, and no special shines. */
  veiled(row, k) {
    const ink = (this.cur.inks ?? this.cur.hues)?.[k < 4 ? 0 : 1];
    return row.dead[k] < -0.05 && !!ink && toInk(row.ink[k], ink).p < 0.16;
  }
  /** Neither clear nor covered as it should be (1.9.8): the video is small, or changes the colours. Not down for sure, and no special: better than no picture at all. */
  dim(row, k) {
    const ink = (this.cur.inks ?? this.cur.hues)?.[k < 4 ? 0 : 1];
    return row.dead[k] < 0.35 && !!ink && Math.abs(toInk(row.ink[k], ink).p) < 0.24;
  }
  /** A moment of the match that was seen before, or a video on pause (1.9.7): what the picture shows, without writing it down again. @param {number} t @param {number | null} sec @param {ArrayLike<number>} px @param {ArrayLike<number> | null} [rail] */
  glance(t, sec, px, rail = null) {
    if (!this.cur) return null;
    this.moved(t);
    const { icons, spacing } = this.placed(px), { row, turned } = this.row(t, px, rail, icons, spacing);
    return this.told(row, turned, sec);
  }
  /**
   * The icons of one picture alone (1.9.7). What hides a few of their sides can send it astray: of the layouts that fit about as well, the one that shows the weapons of the match.
   * @param {ArrayLike<number>} px @returns {{ icons: any[], spacing: number, guns: { mid: number, low: number } | null }}
   */
  placed(px) {
    const scores = spacingScores(px), top = Math.max(...scores), own = SPACINGS[scores.indexOf(top)], look = (/** @type {number} */ spacing) => {
      const icons = readIcons(px, spacing);
      return { icons, spacing, guns: this.guns(px, icons, spacing) };
    };
    let best = look(own);
    for (const s of STOPS) {
      if (between(s, own) <= 0.9 || scores[SPACINGS.indexOf(s)] <= top * FITS) continue;
      const other = look(s);
      if (other.guns && (!best.guns || other.guns.mid > best.guns.mid + 0.04)) best = other;
    }
    return best;
  }

  /** Who carries the Rainmaker or the power clam, or null. @param {ArrayLike<number>} px @param {number} spacing @param {any} row @param {any} m @param {(k: number) => number} place */
  bearer(px, spacing, row, m, place) {
    let best = null;
    for (let k = 0; k < 8; k++) {
      const ink = (m.inks ?? m.hues)?.[k < 4 ? 0 : 1];
      // In a yellow ink nothing tells the fish from the icon.
      if (row.dead[k] > -0.1 || !ink || isGold(ink[0], ink[1], ink[2])) continue;
      const a = artOf(m, k, 3), usual = a.n >= 3 ? (a.gold ??= { n: 0, v: 0 }).n === a.n ? a.gold.v : (a.gold = { n: a.n, v: goldOf(a.sum, a.n) }).v : null;
      if (usual === null) continue;
      const g = goldAt(px, place(k), spacing);
      if (g - usual > GOLD && (!best || g - usual > best.v)) best = { k, v: g - usual };
    }
    return best?.k ?? null;
  }

  /** The special gauges written above the icons, once two looks agree. @param {ArrayLike<number>} px @param {number} spacing @param {any} row @param {any} m @param {(k: number) => number} place */
  charges(px, spacing, row, m, place) {
    m.gauges ??= Array.from({ length: 8 }, () => null);
    let some = false;
    const out = m.gauges.map((g, k) => {
      const c = readCharge(px, place(k), spacing, (m.inks ?? m.hues)?.[k < 4 ? 0 : 1]);
      if (!c) return null;
      // It fills little by little, or starts again.
      const fits = g && row.t - g.t < KEPT && row.t >= g.t && c.n >= g.n - 1 && c.n <= g.n + 2 + FILLS * (row.t - g.t);
      m.gauges[k] = { n: c.n, t: row.t, ok: fits };
      some ||= !!fits;
      return fits ? c.n : null;
    });
    return some ? out : null;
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

/** A stretch longer than this between two pictures was not read. */
const HOLE = 2.4;
/** The first of the pictures that does not come before `t`. @param {{ t: number }[]} rows @param {number} t */
function placeIn(rows, t) {
  let i = 0, j = rows.length;
  while (i < j) {
    const m = (i + j) >> 1;
    if (rows[m].t < t) i = m + 1;
    else j = m;
  }
  return i;
}
/** Where a colour is on the way from an ink to white (0: the ink, 1: white), and how far from that way. */
function toInk(c, ink) {
  const d = ink.map((v) => 255 - v), dd = d.reduce((x, v) => x + v * v, 1), p = c.reduce((x, v, q) => x + (v - ink[q]) * d[q], 0) / dd;
  return { p, off: Math.hypot(...c.map((v, q) => v - ink[q] - p * d[q])) };
}
/** The gold of the Rainmaker and of the clams: as much green as red, no blue. */
const isGold = (r, g, b) => r > 120 && g > r * 0.72 && g < r * 1.12 && b < r * 0.5;
/** How much gold there is where the weapon is, on the average icon or on a picture. */
function goldOf(sum, n) {
  let c = 0;
  for (const i of HANDS) if (isGold(sum[i * 3] / n, sum[i * 3 + 1] / n, sum[i * 3 + 2] / n)) c++;
  return c / HANDS.length;
}
/** The places of the icon where the weapon is. */
const HANDS = Array.from({ length: ICON * ICON }, (_, i) => i).filter((i) => {
  const x = i % ICON, y = Math.floor(i / ICON);
  return y >= 9 && y < 26 && onIcon((x + 0.5) * (64 / ICON), (y + 0.5) * (64 / ICON));
});
function goldAt(px, slot, spacing) {
  const { x, s } = iconAt(slot, spacing), bottom = 74 - (64 - s) * 0.25;
  let c = 0;
  for (const i of HANDS) {
    const y = Math.round(bottom - s + ((Math.floor(i / ICON) + 0.5) / ICON) * s), p = (y * STRIP.w + Math.round(x - 0.52 * s + (((i % ICON) + 0.5) / ICON) * 1.04 * s)) * 4;
    if (isGold(px[p], px[p + 1], px[p + 2])) c++;
  }
  return c / HANDS.length;
}

const noArt = () => Array.from({ length: 8 }, () => ({ n: 0, at: -9, sum: new Float32Array(ICON * ICON * 3) }));
/** The picture of a place: the clear ones once there are enough of them, else those where the weapon hides the ink, else what there is. @param {any} m @param {number} k @param {number} least */
const artOf = (m, k, least) => [m.art, m.veiled, m.dim].find((l) => l && l[k].n >= least)?.[k] ?? m.art[k];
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

const one = (px, slot, spacing) => {
  const a = { n: 0, at: 0, sum: new Float32Array(ICON * ICON * 3) };
  addArt(a, px, slot, spacing, 0);
  return a.sum;
};
/** How much two icons are the same picture, whatever the light: -1 to 1. @param {ArrayLike<number>} a @param {ArrayLike<number>} b both of ICON x ICON x 3 */
export function likePictures(a, b) {
  let num = 0, aa = 0, bb = 0;
  for (let c = 0; c < 3; c++) {
    let n = 0, ma = 0, mb = 0;
    for (const q of MASK) {
      n++;
      ma += a[q + c];
      mb += b[q + c];
    }
    ma /= n;
    mb /= n;
    for (const q of MASK) {
      const x = a[q + c] - ma, y = b[q + c] - mb;
      num += x * y;
      aa += x * x;
      bb += y * y;
    }
  }
  return num / Math.sqrt(aa * bb || 1);
}
/** The points of an icon that are the icon. */
const MASK = Array.from({ length: ICON * ICON }, (_, i) => i).filter((i) => onIcon(((i % ICON) + 0.5) * 2, (Math.floor(i / ICON) + 0.5) * 2)).map((i) => i * 3);

/** How far a colour is from a team's ink towards white: 0 is the ink, 1 is white. @param {number[]} c @param {number[] | null} ink */
function paler(c, ink) {
  if (!ink) return 0;
  let n = 0, d = 0;
  for (let i = 0; i < 3; i++) {
    n += (c[i] - ink[i]) * (255 - ink[i]);
    d += (255 - ink[i]) ** 2;
  }
  return n / (d || 1);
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

/** The team's own ink: the least pale of what its icons show, or their heads. @param {any[]} rows @param {number[]} slots @param {"ink" | "tip"} [part] */
function inkOf(rows, slots, part = "ink") {
  const seen = [];
  for (const r of rows) for (const k of slots) if (r.dead[k] < -0.1) seen.push(r[part][k]);
  if (!seen.length) return null;
  const pale = (c) => Math.min(...c) / Math.max(...c, 1), lo = seen.map(pale).sort((a, b) => a - b)[Math.floor(seen.length * 0.03)];
  const own = seen.filter((c) => pale(c) <= lo + 0.06);
  return [0, 1, 2].map((i) => median(own.map((c) => c[i])));
}

const share = (list, q) => {
  const a = Float64Array.from(list).sort();
  return a.length ? a[Math.floor((a.length - 1) * q)] : 0;
};
/** What the head and the body of each icon show when nothing shines (1.9.7). @param {any[]} rows */
function headsOf(rows) {
  const inks = [[0, 1, 2, 3], [4, 5, 6, 7]].map((s) => [inkOf(rows, s, "tip"), inkOf(rows, s)]);
  return Array.from({ length: 8 }, (_, k) => {
    const [head, body] = inks[k < 4 ? 0 : 1], up = rows.filter((r) => r.dead[k] <= 0.45);
    if (!head || !body || !up.length) return null;
    const base = ["tip", "top"].map((p) => Math.min(WHITE, share(up.map((r) => paler(r[p][k], head)), 0.25)));
    return { head, body, base, clear: base.every((b) => Math.abs(b) <= CLEAR), still: share(up.map((r) => paler(r.ink[k], body)), 0.4) };
  });
}
/** How much the special of a place shines on one picture; about 0 when it is not ready. @param {any} r @param {number} k @param {any[] | null | undefined} heads */
function shineOf(r, k, heads) {
  const h = heads?.[k];
  if (!h || r.dead[k] > 0.45) return 0;
  const [a, b] = ["tip", "top"].map((p, i) => paler(r[p][k], h.head) - h.base[i]), body = paler(r.ink[k], h.body);
  const v = h.clear ? Math.min(a, b) : Math.abs(h.base[0]) <= Math.abs(h.base[1]) ? a : b;
  return Math.max(0, body >= FOLLOWS || body - h.still >= FOLLOWS ? v : v * ALONE);
}
/** When each special was ready, from the first picture that shows it to the last. @param {any[]} rows @param {number} from when the match began, when it was seen @param {number} pace seconds between two pictures @returns {[number, number][][]} */
function shinesOf(rows, from, pace) {
  const heads = headsOf(rows), light = rows.map((r) => heads.map((_, k) => shineOf(r, k, heads))), lit = light.map((l) => l.map((v) => v > PALE));
  // Four that light up together: a flash over the whole picture.
  const flash = new Uint8Array(rows.length), starts = lit.flatMap((l, i) => l.flatMap((x, k) => (x && !lit[i - 1]?.[k] ? [{ i, k }] : [])));
  starts.forEach((s, n) => {
    const t = rows[s.i].t, with_ = new Set([s.k]);
    for (let j = n + 1; j < starts.length && rows[starts[j].i].t - t <= TOGETHER; j++) with_.add(starts[j].k);
    if (with_.size > 3) for (let i = s.i; i < rows.length && rows[i].t <= t + 2 * TOGETHER; i++) flash[i] = 1;
  });
  return heads.map((_, k) => {
    const out = [];
    let on = null, dull = 0;
    rows.forEach((r, i) => {
      if (!lit[i][k]) return void dull++;
      if (on && (r.t - rows[on.b].t <= DIMS || (dull < 2 && r.t - rows[on.b].t <= HIDDEN))) on.b = i;
      else out.push(on = { a: i, b: i, n: 0, top: 0, flash: 0 });
      on.n++;
      on.top = Math.max(on.top, light[i][k]);
      on.flash += flash[i];
      dull = 0;
    });
    return out.filter(({ a, b, n, top, flash: f }) => {
      if (rows[b].t < from + NONE_YET || f * 2 > n || top < (n > 1 ? SURELY : SHINES)) return false;
      // An icon also turns white for an instant when its player is splatted.
      return rows[b].t - rows[a].t >= WHITENS || !rows.slice(b + 1, b + 5).some((r) => r.dead[k] > 0.45 && r.t - rows[b].t < Math.max(0.35, pace * 2.2));
    }).map(({ a, b }) => /** @type {[number, number]} */ ([rows[a].t, rows[b].t]));
  });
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
  const out = [], held = [];
  let right = 0;
  seen.forEach((p, i) => {
    if (!out.length || out.at(-1)[1] !== path[i]) {
      out.push([p.t, path[i]]);
      held.push(0);
    }
    if (p.n !== path[i]) return;
    right++;
    held[held.length - 1]++;
  });
  // Nothing comes after the last pictures to say that they were badly read (1.9.7): far down all at once, it takes several of them, or the zero of a knockout.
  while (out.length > 1 && held.at(-1) < SURE_END) {
    const [, v] = out.at(-1), before = out.at(-2)[1];
    if (before - v <= 3 || (v === 0 && before <= 20)) break;
    out.pop();
    held.pop();
  }
  return right / seen.length > 0.6 ? out : null;
}
/** Pictures that must agree before the last value of a counter is believed, when it is far from the one before. */
const SURE_END = 8;

/** A counter as the match goes (1.9.7): what the pictures say, without the ones badly read. It only goes down. */
export class Falling {
  constructor() {
    /** @type {number | null} */
    this.value = null;
    /** Pictures that agree with it. */
    this.held = 0;
    /** What the last pictures read instead, how many of them, and when. */
    this.other = { n: -1, times: 0, at: 0 };
    /** The value before, while the one shown may still be a mistake, and how many times it was read since. */
    this.before = { n: -1, times: 0 };
  }
  /** @param {number} n what was read, -1 for nothing @param {number} sure @param {number} t @returns {number} the value to show, -1 while there is none */
  add(n, sure, t) {
    if (n < 0 || sure < 0.5) return this.value ?? -1;
    if (this.value === null || n === this.value) {
      this.value = n;
      if (++this.held > 25) this.before.n = -1;
      this.other.times = 0;
      return n;
    }
    // The value before again: it never went down.
    if (n === this.before.n && ++this.before.times > 1) return this.take(n);
    const o = this.other, down = this.value - n;
    // Going down with the objective, a value or two at a time.
    const goes = o.times > 0 && t - o.at < 1.5 && (o.n === n || (n < o.n && o.n - n <= 3));
    this.other = { n, times: goes ? o.times + 1 : 1, at: t };
    return this.other.times >= (down < 0 ? (this.held < 4 ? 3 : 12) : down <= 2 ? 1 : down <= 6 ? 2 : 3) ? this.take(n) : this.value;
  }
  take(n) {
    this.before = { n: this.held > 3 && n < /** @type {number} */ (this.value) - 2 ? /** @type {number} */ (this.value) : -1, times: 0 };
    this.value = n;
    this.held = 1;
    this.other.times = 0;
    return n;
  }
}

/** From the pictures of a match to its film: who was down and when, whose special was ready, the counters, what was not seen. @param {any} m @returns {any} */
export function finish(m) {
  const rows = m.rows, z = m.zero, at = ([a, b]) => [r1(a - z), r1(b - z)], end = rows.at(-1).t;
  const pace = median(rows.slice(1).map((r, i) => r.t - rows[i].t));
  const inks = [inkOf(rows, [0, 1, 2, 3]), inkOf(rows, [4, 5, 6, 7])];
  const down = [], ready = shinesOf(rows, m.top === 300 || m.top === 180 ? z - m.top : -Infinity, pace).map((l) => l.map(([a, b]) => at([a, Math.min(b + pace, end)])));
  const seen = woven(rows, m.mapped);
  for (let k = 0; k < 8; k++) {
    // What the strip showed of them, and the map when it hid it (1.9.8).
    const own = seen === rows ? rows : seen.filter((r) => r.dead[k] !== null);
    // Down for a second, then nothing more is seen: the recording was cut there, or the map opened (1.9.7).
    const cuts = new Map(own.flatMap((r, i) => (i && r.t - own[i - 1].t > UNSEEN ? [[own[i - 1].t, r.t]] : [])));
    // Down until the picture where the player is back.
    const raw = stretches(own, (r) => r.dead[k] > 0.45, { hole: MIN_UP, least: 0 });
    down.push(raw.filter(([a, b]) => b + pace - a >= MIN_DOWN || b + pace >= end - 0.01 || a <= rows[0].t + 0.01 || (b - a >= SEEN_DOWN && cuts.has(b)))
      // Back while nobody was looking: when they usually are, at the latest when they are seen again.
      .map(([a, b]) => at([a, Math.min(Math.max(b + pace, Math.min(cuts.get(b) ?? 0, a + BACK)), end)])));
  }
  const counts = [0, 1].map((q) => descent(rows.map((r) => ({ t: r.t, n: r.n[q], sure: r.sure[q] })))?.map(([t, n]) => [r1(t - z), n]) ?? null);
  const hold = [0, 1].map((q) => (counts[q] ? stretches(rows, (r) => r.hold[q] === true, { hole: 1, least: 0.6 }).map(([a, b]) => at([a, Math.min(b + pace, end)])) : []));
  // Who has the Rainmaker or the clam in hand, where the objective is, and the special gauges when they are written.
  const carry = [], line = [], charge = Array.from({ length: 8 }, () => []);
  for (let k = 0; k < 8; k++) for (const [a, b] of stretches(rows, (r) => r.bear === k, { hole: 1.2, least: 1.2 })) carry.push([...at([a, Math.min(b + pace, end)]), k]);
  const put = steady(rows.filter((r) => r.at !== null && r.at !== undefined));
  for (const r of rows) {
    if (put.has(r) && (!line.length || Math.abs(r.at - line.at(-1)[1]) >= 2.5)) line.push([r1(r.t - z), Math.round(r.at)]);
    r.charge?.forEach((n, k) => {
      const l = charge[k].at(-1), s = r1(r.t - z);
      if (n !== null && (!l || Math.abs(n - l[1]) >= 5 || s - l[0] >= 6)) charge[k].push([s, n]);
    });
  }
  const goals = (m.votes?.goal ?? 0) > (m.votes?.rail ?? 0) * 0.3 || (m.votes?.rail && carry.reduce((n, [a, b]) => n + b - a, 0) > 4);
  const blind = rows.slice(1).flatMap((r, i) => (r.t - rows[i].t > Math.max(1.5, pace * 4) ? [at([rows[i].t, r.t])] : []));
  return {
    // A player's own map was open (1.9.8): these are their eyes, and their team is the one on the left.
    mine: m.mapped?.some((x) => !x.cast) ? { place: whoseMap(rows, m.mapped) } : null,
    zero: z, from: r1(rows[0].t - z), to: r1(end - z), top: m.top, turns: m.turns ?? 0, down, ready, counts, hold, blind, ink: inks, kind: m.mode ? SEEN[m.mode] : rows.length < UNTOLD ? null : kindOf(m.votes ?? {}, rows.length, goals), carry: carry.sort((a, b) => a[0] - b[0]), line, charge: charge.some((l) => l.length) ? charge : null,
    art: m.art.map((_, k) => artOf(m, k, 3)).map((a) => (a.n >= 3 ? { n: a.n, px: Uint8ClampedArray.from(a.sum, (v) => v / a.n) } : null)),
  };
}
/** The objective does not go there and back between two pictures (1.9.8): a place that neither the picture before nor the one after agrees with is a wall behind the line. @param {{ t: number, at: number }[]} rows */
function steady(rows) {
  const near = (a, b) => !!b && Math.abs(a.at - b.at) <= 8 + 12 * Math.abs(a.t - b.t);
  return new Set(rows.filter((r, i) => rows.length < 3 || near(r, rows[i - 1]) || near(r, rows[i + 1])));
}
/** What the film calls each mode. */
const SEEN = { zones: "box", clams: "clams", tower: "rail", rainmaker: "rainmaker", none: null };
/** The kind of counter most pictures showed; with the goals of the Rainmaker or somebody carrying it, that mode for sure. */
function kindOf({ goal: _goal, ...votes }, n, goals) {
  const k = Object.entries(votes).filter(([, v]) => v >= n * 0.2).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  return k === "rail" && goals ? "rainmaker" : k;
}
