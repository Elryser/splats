// Following whatever is being watched (1.9.5): a stream, a tournament's cast, a video on pause, wound back or played twice as fast. One picture
// after the other, it says which second of which match is on screen, writes each second down once, and gives each match when it is over. Nothing
// here knows where the pictures come from.
import { readClock, readIcons, SPACINGS, spacingScores, STRIP } from "./hud.js";
import { RAIL } from "./rail.js";
import { GAUGE } from "./gauge.js";
import { FEED } from "./feed.js";
import { blame, CAUSE, Causes } from "./cause.js";
import { finish, Tracker } from "./track.js";
import { Eyes, victims, whoseEyes } from "./eyes.js";
import { Flow } from "./flow.js";
import { settle } from "./settle.js";
import { Cards } from "./names.js";

/** A clock less sure than this is not one. */
const SURE = 0.85;
/** Without the strip for this long, in seconds of this PC, a match whose end was near is over; any other is, after the second one. */
const OVER = 3.5, LEFT = 45;
/** Pictures of a part already seen that must agree with what was read before it is believed to be the same match, and the share of them. */
const COMPARED = 24, AGREE = 0.6;
/** A film shorter than this is a glimpse. */
const GLIMPSE = 25;
/** The clock shows the same second for longer than this: the video is on pause. */
const STILL = 1.5;
/** The whole picture, looked at this often while the strip is away: the map may be open (1.9.6). */
export const WHOLE = { x: 0, y: 0, w: 1280, h: 720 };
const CARDS = 0.35;

/** A match nobody told about: its places are its players. @param {any} raw what the tracker gives @param {{ turf: boolean, guns?: (string | null)[], art?: Map<string, Float32Array> }} o */
export function filmOfAny(raw, { turf, guns = [], art }) {
  const L = turf ? 180 : 300, len = Math.round(Math.max(20, raw.to + L) * 10) / 10, players = Array.from({ length: 8 }, (_, ord) => ({ ord, team: ord < 4 ? "us" : "them", deaths: null })), film = settle(raw, { rule: turf ? "turf" : "zones", duration: len, players });
  if (!film) return null;
  film.check = { ...film.check, seen: 0, of: 0, off: 0 };
  delete film.check.kills;
  if (art && raw.causes?.length) {
    const by = blame(raw.causes.map((c) => ({ ...c, t: c.t + L })), film, (k) => art.get(guns[k] ?? ""));
    if (by.length) film.by = by;
  }
  const T = ([a, b]) => [Math.max(0, a + L), b + L], who = whoseEyes({ ready: film.ready, down: film.down }, { gauge: film.eyes?.gauge ?? [], ready: (raw.eyes?.ready ?? []).map(T) }, [[0, len]]);
  // Whose eyes it was could not be told before now: the splats go to the other side of whoever is followed.
  if (film.eyes && who !== null) film.eyes.kills = victims((raw.eyes?.kills ?? []).map((t) => t + L), film.down, who < 4 ? 0 : 1);
  return { film, len, who, L };
}
/** Whether the match is a Turf War: three minutes on the clock and nothing under it. @param {any} raw */
export const isTurf = (raw) => raw.top <= 180 && raw.top > 170 && raw.kind === null;
const RULE = { box: "zones", clams: "clams", rail: "tower", rainmaker: "rainmaker" };
/** The mode told by the counters; null while they say nothing. @param {any} raw */
export const ruleSeen = (raw) => (isTurf(raw) ? "turf" : RULE[raw.kind] ?? null);

/** Two films of the same match, or of parts of it: over what both show, the falls are at the same times. @param {any} a @param {any} b */
export function sameMatch(a, b) {
  const from = Math.max(a.from, b.from) + 0.5, to = Math.min(a.to, b.to) - 0.5;
  if (to - from < 10) return false;
  const falls = (f) => f.down.flatMap((l, k) => l.filter(([t]) => t > from && t < to).map(([t]) => ({ t, k })));
  const x = falls(a), y = falls(b), hit = x.filter((p) => y.some((q) => q.k === p.k && Math.abs(q.t - p.t) < 1.6)).length, n = Math.max(x.length, y.length);
  // Nobody fell in what they share: the inks are all there is to go by.
  const ink = [0, 1].every((s) => !a.ink?.[s] || !b.ink?.[s] || Math.hypot(...a.ink[s].map((v, i) => v - b.ink[s][i])) < 40);
  return ink && (n ? hit / n >= 0.7 : to - from > 25);
}
const seen = (f) => f.to - f.from - f.blind.reduce((n, [a, b]) => n + b - a, 0);

export class Watcher {
  /** `onMatch(raw)`: a match is over; `onBetter(raw, i)`: the i-th of them was seen again, more of it this time. @param {{ onMatch?: (raw: any) => void, onBetter?: (raw: any, i: number) => void }} [o] */
  constructor({ onMatch, onBetter } = {}) {
    this.onMatch = onMatch ?? (() => {});
    this.onBetter = onBetter ?? (() => {});
    this.flow = new Flow();
    /** The matches seen so far. @type {any[]} */
    this.done = [];
    this.now = null;
    this.again = false;
    /** When the strip was last there, and when the clock last changed, in seconds of this PC. */
    this.lastSeen = -1e9;
    this.moved = -1e9;
    /** The clock waits before the start; when the last match ended. */
    this.waits = false;
    this.over = -1e9;
    /** Which of the matches ended last. */
    this.latest = -1;
    this.fresh();
  }
  fresh() {
    this.tracker = new Tracker({ onMatch: (f) => this.ended(f), lost: 1e9 });
    this.eyes = new Eyes();
    this.causes = new Causes();
    this.cards = new Cards();
    this.opened = -9;
    this.compared = [0, 0];
  }
  get cur() {
    return this.tracker.cur;
  }

  /**
   * One picture. @param {number} wall seconds of this PC @param {(area: { x: number, y: number, w: number, h: number }) => Uint8ClampedArray} crop a part of the
   * game's picture, in a 1280 x 720 one
   * @returns {boolean} whether the strip is there
   */
  look(wall, crop) {
    const strip = crop(STRIP), c = readClock(strip), sec = c && c.sure > SURE ? c.sec : null, had = this.flow.sec;
    if (sec === null && this.cur?.running && wall - this.opened > CARDS) {
      this.opened = wall;
      this.cards.add(crop(WHOLE), this.cur.inks);
    }
    const f = this.flow.add(wall, sec, () => this.same(strip));
    if (sec !== null) {
      this.lastSeen = wall;
      if (sec !== had) this.moved = wall;
    }
    this.waits = (sec === 300 || sec === 180) && !this.cur?.running;
    if (f?.jump === "new") {
      this.close(false);
      this.fresh();
    }
    if (!f) return sec !== null;
    this.again = f.again && !!this.cur;
    if (this.again) {
      if (sec !== null) this.compare(f.t, strip);
      return true;
    }
    const now = this.tracker.add(f.t, strip, crop(RAIL));
    if (now) {
      this.now = now;
      if (now.running) {
        this.eyes.add(f.t, crop(GAUGE), crop(FEED));
        if (now.down.some((d, k) => d && k > 3 === now.turned)) this.causes.add(f.t, crop(CAUSE));
      }
    } else if (this.cur && wall - this.lastSeen > (this.near() ? OVER : LEFT)) this.close();
    return !!now;
  }

  /** Whether the game may be showing the whole stage from above (1.9.6): before the start, or behind the result. @param {number} wall @returns {"start" | "end" | null} */
  wide(wall) {
    if (this.waits) return "start";
    return wall - this.over < 18 && wall - this.over > 3 && wall - this.lastSeen > 2 ? "end" : null;
  }
  /** The end of the match was near when the strip went away: the time was up, or a counter was at zero. */
  near() {
    const r = this.cur?.rows.at(-1);
    return !!r && ((this.flow.sec ?? 99) <= 1 || r.n.some((n) => n >= 0 && n <= 1));
  }
  /** The icons are still those of the match being followed. */
  same(strip) {
    const m = this.cur;
    if (!m?.inks?.[0] || !m.inks[1]) return true;
    const e = spacingScores(strip);
    return this.tracker.same(readIcons(strip, SPACINGS[e.indexOf(Math.max(...e))]), m);
  }
  /** Seen again, or another match in the same colours? Who is down tells. */
  compare(t, strip) {
    const e = spacingScores(strip), icons = readIcons(strip, SPACINGS[e.indexOf(Math.max(...e))]), n = [0, 4].map((a) => icons.slice(a, a + 4).filter((i) => i.dead > 0.45).length), rows = this.cur.rows;
    let i = 0, j = rows.length;
    while (i < j) {
      const m = (i + j) >> 1;
      if (rows[m].t < t - 0.7) i = m + 1;
      else j = m;
    }
    let some = false, fits = false;
    for (; i < rows.length && rows[i].t <= t + 0.7; i++) {
      const r = [0, 4].map((a) => rows[i].dead.slice(a, a + 4).filter((d) => d > 0.45).length);
      some = true;
      fits ||= (r[0] === n[0] && r[1] === n[1]) || (r[0] === n[1] && r[1] === n[0]);
    }
    if (!some || (fits && !n[0] && !n[1])) return; // everybody standing says nothing
    this.compared[0]++;
    if (fits) this.compared[1]++;
    if (this.compared[0] >= COMPARED && this.compared[1] / this.compared[0] < AGREE) {
      this.flow.split();
      this.close(false);
      this.fresh();
    } else if (this.compared[0] >= COMPARED * 3) this.compared = [0, 0];
  }

  /** The match being followed is over, or nothing more of it will come: the next clock belongs to another one. `next`: false when it is already there. */
  close(next = true) {
    if (this.cur && next) this.over = this.lastSeen;
    if (this.cur) this.tracker.end();
    if (next) this.flow.zero = null;
    this.now = null;
    this.again = false;
  }
  /** @param {any} film */
  ended(film) {
    const raw = this.with(film), at = this.done.findIndex((x) => sameMatch(x, raw));
    if (seen(raw) < GLIMPSE) return;
    this.latest = at < 0 ? this.done.length : at;
    if (at < 0) {
      this.done.push(raw);
      return this.onMatch(raw);
    }
    if (seen(raw) <= seen(this.done[at]) + 5) return;
    this.done[at] = raw;
    this.onBetter(raw, at);
  }
  /** @param {any} film */
  with(film) {
    return { ...film, eyes: this.eyes.between(film.zero, film.from, film.to), words: this.eyes.words(film.zero, film.from, film.to), cards: this.cards, causes: this.causes.all().map((c) => ({ ...c, t: c.t - film.zero })) };
  }

  /** The match so far, as the tracker would give it if it ended now; null before there is enough of it. */
  sofar() {
    return this.cur && this.cur.rows.length > 12 && this.cur.running ? this.with(finish(this.cur)) : null;
  }
  /** Where the picture is in the match, in seconds from the clock's 0:00 (minus three hundred at the start); null when no match is on. @param {number} wall */
  time(wall) {
    return this.cur && this.flow.zero !== null ? this.flow.t - this.flow.zero + (this.still(wall) ? 0 : Math.min(0.5, (wall - this.flow.wall) * this.flow.rate)) : null;
  }
  /** @param {number} wall */
  still(wall) {
    return !!this.cur && (this.flow.sec ?? 0) > 0 && this.flow.ran && wall - this.moved > STILL / Math.min(1, this.flow.rate);
  }
}
