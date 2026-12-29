// Following whatever is being watched (1.9.5): a stream, a tournament's cast, a video on pause, wound back or played twice as fast. One picture
// after the other, it says which second of which match is on screen, writes each second down once, and gives each match when it is over. Nothing
// here knows where the pictures come from.
import { readClock, STRIP } from "./hud.js";
import { RAIL } from "./rail.js";
import { GAUGE } from "./gauge.js";
import { FEED } from "./feed.js";
import { blame, CAUSE, Causes } from "./cause.js";
import { finish, Tracker } from "./track.js";
import { Eyes, victims, whoseEyes } from "./eyes.js";
import { Flow } from "./flow.js";
import { settle } from "./settle.js";
import { Cards, mapOpen } from "./names.js";
import { crossedOn, deadOf, whoseMap } from "./crossed.js";
import { JUDGES, Jury } from "./judge.js";
import { Instant } from "./instant.js";
import { Light } from "./light.js";
import { Banners, COLUMNS } from "./banners.js";
import { MODE, modeLook, sameMode } from "./mode_name.js";

/** A clock less sure than this is not one. */
const SURE = 0.85;
/** Without the strip for this long, in seconds of this PC, a match that had reached its end is over; one that was close to it, after the second one; any
 * other, after the last one: a cast leaves the match for a while and comes back to it. */
const OVER = 3.5, SOON = 10, LEFT = 45;
/** Close to the end: what is left on the clock, or on a counter (a knockout takes the last points at once). */
const LATE = 8, FEW = 15, LAST = 40;
/** Pictures of a part already seen that must agree with what was read before it is believed to be the same match, and the share of them. */
const COMPARED = 24, AGREE = 0.6;
/** How much the icons look like those of the match: from here on they are, up to there they are another match's. Measured: 0.6 at least, 0.35 at most. */
const OURS = 0.5, OTHERS = 0.47;
/** A film shorter than this is a glimpse. */
const GLIMPSE = 25;
/** Pictures from which a match can be shown. */
const ENOUGH = 6;
/** The clock shows the same second for longer than this: the video is on pause. */
const STILL = 2;
/** The very same picture for this long with the time up: the video stopped on its last one (1.9.7). */
const FROZEN = 6;
/** The whole picture, looked at this often while the strip is away: the map may be open (1.9.6). */
export const WHOLE = { x: 0, y: 0, w: 1280, h: 720 };
const CARDS = 0.35;
/** The banners before a match (1.9.8): how often they are looked for while no match is on; without the strip for how long one can be over; until when they are those of the match that comes. */
const LINES = 0.3, OFFSTAGE = 2, LINED = 75;
/** The name of the mode comes in on a splash that grows: read once two pictures in a row are this much alike. */
const STEADY = 0.93;

/** The last points of a knockout go all at once (1.9.7): the strip leaves before its counter shows zero. Over before the time was up, the match ended that way. @param {any} film @param {any} raw */
function knockout(film, raw) {
  if (!raw.whole || raw.to > -2 || !film.counts) return;
  const last = film.counts.map((c) => c?.at(-1)[1] ?? 100), s = last[0] < last[1] ? 0 : 1;
  if (last[0] !== last[1] && last[s] > 0 && last[s] <= FEW) film.counts[s].push([film.len, 0]);
}
/** A match nobody told about: its places are its players. @param {any} raw what the tracker gives @param {{ turf: boolean, guns?: (string | null)[], art?: Map<string, Float32Array> }} o */
export function filmOfAny(raw, { turf, guns = [], art }) {
  const L = turf ? 180 : 300, len = Math.round(Math.max(20, raw.to + L) * 10) / 10, players = Array.from({ length: 8 }, (_, ord) => ({ ord, team: ord < 4 ? "us" : "them", deaths: null })), film = settle(raw, { rule: turf ? "turf" : "zones", duration: len, players });
  if (!film) return null;
  knockout(film, raw);
  film.check = { ...film.check, seen: 0, of: 0, off: 0 };
  delete film.check.kills;
  if (art && raw.causes?.length) {
    const by = blame(raw.causes.map((c) => ({ ...c, t: c.t + L })), film, (k) => art.get(guns[k] ?? ""));
    if (by.length) film.by = by;
  }
  const T = ([a, b]) => [Math.max(0, a + L), b + L], eyes = whoseEyes({ ready: film.ready, down: film.down }, { gauge: film.eyes?.gauge ?? [], ready: (raw.eyes?.ready ?? []).map(T) }, [[0, len]]);
  // Their opened map says it better than their gauge; a player is always on the left of their own screen (1.9.8).
  const who = raw.mine?.place ?? (raw.mine && eyes !== null && eyes > 3 ? null : eyes);
  // Whose eyes it was could not be told before now: the splats go to the other side of whoever is followed.
  if (film.eyes && who !== null) film.eyes.kills = victims((raw.eyes?.kills ?? []).map((t) => t + L), film.down, who < 4 ? 0 : 1);
  return { film, len, who, L };
}
/** Whether the match is a Turf War: three minutes on the clock and nothing under it. @param {any} raw */
export const isTurf = (raw) => raw.top <= 180 && raw.top > 170 && raw.kind === null;
const RULE = { box: "zones", clams: "clams", rail: "tower", rainmaker: "rainmaker" };
/** Seen from its start, or nearly, and most of it (1.9.7): then the numbers of the players are those of the match. @param {any} raw @param {any} film */
export const complete = (raw, film) => raw.from <= (isTurf(raw) ? -180 : -300) + 15 && (film.check?.covered ?? 0) >= 0.7;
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
/** A few points of a picture, as one number: the same twice when nothing moved. */
function sumOf(px) {
  let sum = 7;
  for (let i = 0; i < px.length; i += 388) sum = (sum * 31 + px[i]) | 0;
  return sum;
}

/** The icons are still those of the match being followed: its eight weapons at their places, else its two inks. @param {any} tracker @param {any} strip @param {boolean} [back] the clock has gone back by more than a minute */
export function sameEight(tracker, strip, back = false) {
  const m = tracker.cur;
  if (!m) return true;
  const { icons, guns: v } = tracker.placed(strip);
  // Too few icons to compare: the inks, once they are known.
  if (!v) return !m.inks?.[0] || !m.inks[1] || tracker.same(icons, m);
  if (v.mid <= OTHERS) return false;
  // The next map of a set may be played by the same eight, in other inks.
  if (v.low >= OURS) return !tracker.otherInks(icons, m);
  // Half of them: badly seen, or one of the two teams has changed. A clock that goes back tells.
  return !back && !tracker.otherInks(icons, m);
}

export class Watcher {
  /** `onMatch(raw)`: a match is over; `onBetter(raw, i)`: the i-th of them was seen again, more of it this time; `onSame(raw, i)`: again, and no more of it.
   * @param {{ onMatch?: (raw: any) => void, onBetter?: (raw: any, i: number) => void, onSame?: (raw: any, i: number) => void, onJudged?: (verdict: { won: 0 | 1 | null, share: number }, raw: any) => void, onOpened?: (px: Uint8ClampedArray, t: number) => void }} [o] `onJudged`: what the judges
   * showed after that match, the side 0 being the places 0 to 3; `onOpened`: the whole picture while the map is open, and when it is, in seconds from the clock's 0:00 (1.9.8) */
  constructor({ onMatch, onBetter, onSame, onJudged, onOpened } = {}) {
    this.onOpened = onOpened ?? null;
    this.onJudged = onJudged ?? (() => {});
    this.onMatch = onMatch ?? (() => {});
    this.onBetter = onBetter ?? (() => {});
    this.onSame = onSame ?? (() => {});
    this.flow = new Flow();
    /** The matches seen so far. @type {any[]} */
    this.done = [];
    this.now = null;
    this.again = false;
    /** What the clock of the last picture showed. @type {number | null} */
    this.sec = null;
    /** When the strip was last there, and when the clock last changed, in seconds of this PC. */
    this.lastSeen = -1e9;
    this.moved = -1e9;
    /** Pictures since then: few of them say nothing of a pause, the PC may only be slow. */
    this.held = 0;
    /** The clock waits before the start; when the last match ended. */
    this.waits = false;
    this.over = -1e9;
    /** Which of the matches ended last. */
    this.latest = -1;
    /** The match whose judges are awaited, and since when. @type {{ raw: any, at: number, jury: Jury } | null} */
    this.verdict = null;
    /** What a pale or a dark video does to every picture (1.9.8). */
    this.light = new Light();
    /** Who plays the next match, as its banners said (1.9.8), when, and over how many pictures; `mode`: how the name of its mode is written. @type {{ at: number, pics: (import("./names.js").Pic | null)[], n: number, mode: string | null } | null} */
    this.lineup = null;
    this.banners = new Banners();
    this.lined = this.showed = -1e9;
    /** The name of the mode on the last picture. @type {string | null} */
    this.wrote = null;
    /** The match whose names were given. @type {any} */
    this.named = null;
    /** How long the match may leave the picture before it is over (1.9.7): less when nobody can cut to something else. */
    this.left = LEFT;
    /** The picture does not change at all: since when, what it is, and the one a match ended on. */
    this.frozen = { at: -1e9, sum: NaN, end: NaN };
    this.fresh();
  }
  fresh() {
    this.tracker = new Tracker({ onMatch: (f) => this.ended(f), lost: 1e9 });
    this.eyes = new Eyes();
    this.causes = new Causes();
    this.cards = new Cards();
    this.opened = -9;
    this.mapped = -1e9;
    this.compared = [0, 0];
    /** When the weapons were last looked at, and how many times in a row they were others. */
    this.checked = -1e9;
    this.foreign = 0;
    /** What has just happened (1.9.7). */
    this.instant = new Instant();
  }
  get cur() {
    return this.tracker.cur;
  }

  /**
   * One picture. @param {number} wall seconds of this PC @param {(area: { x: number, y: number, w: number, h: number }) => Uint8ClampedArray} given a part of the
   * game's picture, in a 1280 x 720 one
   * @returns {boolean} whether the strip is there
   */
  look(wall, given) {
    const as = given(STRIP), sum = sumOf(as);
    // Still the last picture of a video whose match was given.
    if (sum === this.frozen.end) return true;
    this.frozen.end = NaN;
    const c = readClock(as), sec = c && c.sure > SURE ? c.sec : null, had = this.flow.sec;
    if (sec !== null) this.light.see(as, sec);
    const crop = (/** @type {{ x: number, y: number, w: number, h: number }} */ a) => this.light.fix(given(a)), strip = this.light.fix(as);
    this.sec = sec;
    if (sec === null && this.verdict && !this.cur && wall - this.opened > CARDS) {
      this.opened = wall;
      this.hear(crop(WHOLE), wall);
    }
    let open = null;
    if (sec === null && this.cur?.running && wall - this.opened > CARDS) {
      this.opened = wall;
      // The map is open: the match goes on behind it, whatever the time is (1.9.7).
      const whole = this.light.clear(given(WHOLE));
      if (whole && (this.cards.add(whole, this.cur.inks) || mapOpen(whole))) this.mapped = wall, open = whole;
    }
    if (sec === null && wall - this.lined > LINES && (!this.cur || wall - Math.max(this.lastSeen, this.mapped) > OFFSTAGE)) {
      this.lined = wall;
      this.before(wall, given);
    }
    const f = this.flow.add(wall, sec, () => this.same(strip, sec));
    if (open && f && !f.again && !f.jump && this.cur) {
      // The strip is hidden: the cards say who is down (1.9.8).
      const c = crossedOn(open, this.cur.inks);
      if (c && f.t > this.cur.last && f.t > (this.cur.mapped?.at(-1)?.t ?? -1e9)) {
        const look = { t: f.t, ...c }, all = this.cur.mapped ??= [];
        all.push(look);
        this.instant.told(deadOf(look, c.cast ? null : whoseMap(this.cur.rows, all)), f.t, this.cur);
      }
    }
    if (open && this.onOpened && !f?.again) {
      const t = this.time(wall);
      if (t !== null) this.onOpened(open, t);
    }
    if (sec !== null) {
      this.lastSeen = wall;
      this.held++;
      if (sec !== had) this.moved = wall, this.held = 0;
    }
    this.waits = (sec === 300 || sec === 180) && !this.cur?.running;
    if (f?.jump === "new") {
      this.close(false);
      this.fresh();
    }
    if (!f) return sec !== null;
    if (f.jump) this.eyes.elsewhere();
    // Wound back to what nobody has read yet: it is not "again".
    this.again = f.again && !!this.cur && this.tracker.had(f.t);
    // Seen before, or on pause: nothing to write down, and what the picture shows all the same.
    if (this.again || (sec !== null && this.cur?.running && Math.abs(f.t - this.cur.last) < 0.005)) {
      if (sec === null) return true;
      this.now = this.tracker.glance(f.t, sec, strip, crop(RAIL));
      this.instant.add(this.now, this.cur, false);
      if (this.again) this.compare(f.t, strip);
      else this.stopped(wall, sum);
      return true;
    }
    const now = this.tracker.add(f.t, strip, crop(RAIL));
    if (this.cur && this.cur !== this.named) {
      this.named = this.cur;
      if (this.lineup && wall - this.lineup.at < LINED) Object.assign(this.cards, { lineup: this.lineup.pics, mode: this.lineup.mode });
      this.lineup = null;
      this.banners.clear();
    }
    if (now) {
      this.now = now;
      // In overtime there is no clock any more, and the match goes on.
      this.lastSeen = wall;
      this.instant.add(now, this.cur);
      this.cards.back();
      if (now.running) {
        this.eyes.add(f.t, crop(GAUGE), crop(FEED));
        if (now.down.some((d, k) => d && k > 3 === now.turned)) this.causes.add(f.t, crop(CAUSE));
      }
    } else if (this.cur && wall - Math.max(this.lastSeen, this.mapped) > (this.near() ? OVER : this.near(true) ? SOON : this.left)) this.close();
    if (now) this.stopped(wall, sum);
    return !!now;
  }
  /** Before a match, its eight banners: who plays is known before the clock is even there. @param {number} wall @param {(area: any) => Uint8ClampedArray} given */
  before(wall, given) {
    const px = COLUMNS.map(given);
    if (!px.every(Boolean)) return;
    if (!this.banners.add(px)) return void (wall - this.showed > OFFSTAGE && this.banners.clear());
    this.showed = wall;
    const pics = this.banners.names();
    if (!pics) return;
    const look = modeLook(given(MODE)), mode = look && this.wrote && sameMode(look, this.wrote) > STEADY ? look : null;
    this.wrote = look;
    this.lineup = { at: wall, pics, n: this.banners.n, mode: mode ?? this.lineup?.mode ?? null };
    // Nobody shows them in the middle of a match: the one that had left the picture is over.
    if (this.cur) this.close();
  }
  /** The video stopped on its last picture, once the time was up or a counter at zero: the match is over. */
  stopped(wall, sum) {
    if (sum !== this.frozen.sum || !this.cur?.running || !this.near()) Object.assign(this.frozen, { at: wall, sum });
    if (wall - this.frozen.at <= FROZEN) return;
    this.frozen.end = sum;
    this.close();
  }

  /** Whether the game may be showing the whole stage from above (1.9.6): before the start, or behind the result. @param {number} wall @returns {"start" | "end" | null} */
  wide(wall) {
    if (this.waits) return "start";
    return wall - this.over < 18 && wall - this.over > 3 && wall - this.lastSeen > 2 ? "end" : null;
  }
  /** The match had come to its end when the strip went away: the time was up, or a counter was at zero. @param {boolean} [about] or was about to
   * @param {boolean} [last] at the farthest it was seen, wherever the video is now */
  near(about = false, last = false) {
    const m = this.cur;
    if (!m?.rows.length) return false;
    const end = last ? m.rows.at(-1).t : m.at ?? m.last, sec = last ? Math.round(m.zero - end - 0.5) : this.flow.sec ?? 99;
    if (sec <= (about ? LATE : 1)) return true;
    // A counter badly read once says nothing: the two last times it was, in the last seconds.
    return this.short(m.rows.filter((r) => r.t > end - 3 && r.t <= end + 0.05).slice(-LAST), about ? FEW : 1);
  }
  /** A counter was that low on the last of these pictures. @param {any[]} last @param {number} most */
  short(last, most) {
    return [0, 1].some((s) => {
      const n = last.filter((r) => r.n[s] >= 0).map((r) => r.n[s]);
      return n.length > last.length / 3 && n.at(-1) <= most && (n.at(-2) ?? n.at(-1)) <= most + 3;
    });
  }
  /** The icons are still those of the match being followed. @param {any} strip @param {number | null} sec what the clock shows */
  same(strip, sec) {
    return sameEight(this.tracker, strip, sec !== null && sec > (this.flow.sec ?? 0) + 60);
  }
  /** Seen again, or another match in the same colours? Who is down tells. */
  compare(t, strip) {
    const { icons, guns } = this.tracker.placed(strip), v = t - this.checked > 0.9 || t < this.checked ? guns : null, n = [0, 4].map((a) => icons.slice(a, a + 4).filter((i) => i.dead > 0.45).length), rows = this.cur.rows;
    if (v !== null) {
      this.checked = t;
      // Other weapons, twice in a row: another match, whatever its colours.
      this.foreign = v.mid < OTHERS ? this.foreign + 1 : 0;
      if (this.foreign > 1) return this.split();
    }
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
      this.split();
    } else if (this.compared[0] >= COMPARED * 3) this.compared = [0, 0];
  }
  /** What was taken for the same match seen again is another one. */
  split() {
    this.flow.split();
    this.close(false);
    this.fresh();
  }

  /** The match being followed is over, or nothing more of it will come: the next clock belongs to another one. `next`: false when it is already there. */
  close(next = true) {
    /** Its end was seen, or was about to come. */
    this.whole = this.near(true, true);
    if (this.cur && next) this.over = this.lastSeen;
    if (this.cur) this.tracker.end();
    if (next) this.flow.zero = null;
    this.now = null;
    this.again = false;
  }
  /** The judges, once the match has left the picture. */
  hear(px, wall) {
    const v = /** @type {NonNullable<typeof this.verdict>} */ (this.verdict);
    if (wall - v.at > JUDGES) return void (this.verdict = null);
    const said = px && v.jury.see(px, wall);
    if (!said) return;
    this.verdict = null;
    this.onJudged(said, v.raw);
  }
  /** @param {any} film */
  ended(film) {
    const raw = this.with(film), at = this.done.findIndex((x) => sameMatch(x, raw));
    if (seen(raw) < GLIMPSE) return;
    this.verdict = { raw, at: this.lastSeen, jury: new Jury(raw.ink) };
    this.latest = at < 0 ? this.done.length : at;
    if (at < 0) {
      this.done.push(raw);
      return this.onMatch(raw);
    }
    if (seen(raw) <= seen(this.done[at]) + 5) return this.onSame(raw, at);
    this.done[at] = raw;
    this.onBetter(raw, at);
  }
  /** @param {any} film */
  with(film) {
    return { ...film, whole: !!this.whole, eyes: this.eyes.between(film.zero, film.from, film.to), words: this.eyes.words(film.zero, film.from, film.to), cards: this.cards, causes: this.causes.all().map((c) => ({ ...c, t: c.t - film.zero })) };
  }

  /** The match so far, as the tracker would give it if it ended now; null before there is enough of it. */
  sofar() {
    return this.cur && this.cur.rows.length > ENOUGH && this.cur.running ? this.with(finish(this.cur)) : null;
  }
  /** Where the picture is in the match, in seconds from the clock's 0:00 (minus three hundred at the start); null when no match is on. @param {number} wall */
  time(wall) {
    return this.cur && this.flow.zero !== null ? this.flow.t - this.flow.zero + (this.still(wall) ? 0 : Math.min(0.5, (wall - this.flow.wall) * this.flow.rate)) : null;
  }
  /** @param {number} wall */
  still(wall) {
    return !!this.cur && (this.flow.sec ?? 0) > 0 && this.flow.ran && this.held > 3 && wall - this.moved > STILL / Math.min(1, this.flow.rate);
  }
}
