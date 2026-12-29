// What has just happened, told on the picture where it shows (1.9.7): who goes down, whose special shines, who throws theirs, who takes the objective.
// The film of a match explains later; this only says it at once. Two pictures must agree, never more.
import { PALE, SHINES } from "./track.js";

/** @typedef {{ id: "down" | "ready" | "used" | "wipe" | "hold" | "free" | "lead", t: number, k: number | null, side: 0 | 1, lost?: boolean }} Moment `t`: seconds from the clock's 0:00; `lost`: with a special ready */
/** A special that is kept is only news after this long; how many moments are kept: those of a whole match. */
const KEPT = 1, MOST = 400;
/** Pictures further apart than this may have missed the rest of a special thrown at once. */
const APART = 0.15;
/** Pictures further apart than this: something else was on screen, or the video has gone elsewhere. The same thing is not told twice within this long. */
const CUT = 4, TWIN = 1.2;
const sideOf = (k) => /** @type {0 | 1} */ (k < 4 ? 0 : 1);

export class Instant {
  /** The match it is about. @type {any} */
  of = null;
  /** The latest last. @type {Moment[]} */
  list = [];
  /** Who is down, whose special is ready, as the last two pictures say. @type {boolean[]} */
  down = [];
  /** @type {boolean[]} */
  ready = [];
  constructor() {
    this.clear();
  }
  clear(m = null) {
    this.of = m;
    this.list = [];
    this.down = Array(8).fill(false);
    this.ready = Array(8).fill(false);
    this.each = Array.from({ length: 8 }, () => ({ dead: 0, up: 0, shine: 0, dull: 0, since: 0, top: 0, said: false }));
    this.holds = null;
    this.leads = null;
    this.may = { hold: null, n: 0, lead: null, m: 0 };
    this.last = null;
  }

  /**
   * One picture. @param {any} now what the tracker says of it @param {any} m the match it belongs to @param {boolean} [fresh] false for a moment that was
   * read before, or a pause @returns {Moment[]} what is new
   */
  add(now, m, fresh = true) {
    if (!now || !m) return [];
    if (m !== this.of) this.clear(m);
    if (!fresh) return this.seen(now), [];
    const gap = this.last === null ? 0 : now.t - this.last, t = now.t - now.zero, out = [];
    if (this.last === null || gap < 0 || gap > CUT) this.join(now);
    this.last = now.t;
    if (!now.running) return [];
    const say = (id, k, side, more = {}) => out.push({ id, t, k, side, ...more });
    // Under a flash of the whole picture every icon is white.
    const lit = now.shine.map((v, k) => !now.down[k] && v > PALE), flash = lit.filter((x, k) => x && !this.ready[k] && now.shine[k] > SHINES).length > 3, early = now.sec >= m.top - (m.top === 300 || m.top === 180 ? 5 : 1);
    for (let k = 0; k < 8; k++) {
      const e = this.each[k];
      if (now.down[k]) {
        e.dead++;
        e.up = 0;
        if (e.dead < 2 || this.down[k]) continue;
        this.down[k] = true;
        // The icon turns white for an instant when its player falls: only a special that was there before is lost.
        say("down", k, sideOf(k), this.ready[k] ? { lost: true } : {});
        this.ready[k] = false;
        Object.assign(e, { shine: 0, dull: 0, top: 0, said: false });
        continue;
      }
      e.up++;
      e.dead = 0;
      if (e.up > 1) this.down[k] = false;
      if (this.down[k] || flash || early) continue;
      if (lit[k]) {
        if (!e.shine) e.since = now.t;
        e.shine++;
        e.dull = 0;
        e.top = Math.max(e.top, now.shine[k]);
        if (!this.ready[k] && e.shine > 1 && now.t - e.since > 0.17) this.ready[k] = true;
        if (this.ready[k] && !e.said && now.t - e.since >= KEPT) {
          e.said = true;
          say("ready", k, sideOf(k));
        }
      } else if (e.shine) {
        if (++e.dull < 2) continue;
        // Seen once between two pictures far apart, and nobody fell: thrown at once.
        if (this.ready[k] || (e.shine === 1 && e.top > SHINES && gap > APART)) say("used", k, sideOf(k));
        this.ready[k] = false;
        Object.assign(e, { shine: 0, dull: 0, top: 0, said: false });
      }
    }
    for (const s of /** @type {const} */ ([0, 1])) if (out.some((x) => x.id === "down" && x.side === s) && this.down.slice(s * 4, s * 4 + 4).every(Boolean)) say("wipe", null, s);
    this.objective(now, say);
    // The edge of a part read before: already told.
    const more = out.filter((x) => !this.list.some((y) => y.id === x.id && y.k === x.k && y.side === x.side && Math.abs(y.t - x.t) < TWIN));
    if (more.length) this.list = [...this.list, ...more].sort((a, b) => a.t - b.t).slice(-MOST);
    return more;
  }
  /** The match is joined, or the video has gone elsewhere: whoever is down fell when nobody was looking, and a special may have been ready for long. */
  join(now) {
    for (let k = 0; k < 8; k++) {
      const down = now.down[k], lit = !down && now.running && now.shine[k] > PALE && now.sec < 290;
      this.down[k] = down;
      this.ready[k] = lit;
      this.each[k] = { dead: down ? 9 : 0, up: down ? 0 : 9, shine: lit ? 9 : 0, dull: 0, since: now.t, top: lit ? now.shine[k] : 0, said: lit };
    }
    const [a, b] = now.hold ?? [null, null], [x, y] = now.counts;
    this.holds = a === b ? null : a ? 0 : 1;
    this.leads = x < 0 || y < 0 || x === y ? null : x < y ? 0 : 1;
    this.may = { hold: this.holds, n: 0, lead: this.leads, m: 0 };
  }
  /** The map hides the strip: its cards say who is down (1.9.8), two looks in a row as well. @param {(number | null)[]} dead of each place, null where nobody knows @param {number} t as the tracker counts it @param {any} m */
  told(dead, t, m) {
    if (m !== this.of || this.last === null || t < this.last) return;
    this.last = t;
    const at = t - m.zero, fell = dead.flatMap((d, k) => {
      const e = this.each[k];
      if (d === null) return [];
      e.dead = d ? e.dead + 1 : 0;
      e.up = d ? 0 : e.up + 1;
      if (e.up > 1) this.down[k] = false;
      if (e.dead < 2 || this.down[k]) return [];
      const lost = this.ready[k];
      this.down[k] = true;
      this.ready[k] = false;
      Object.assign(e, { shine: 0, dull: 0, top: 0, said: false });
      return [/** @type {Moment} */ ({ id: "down", t: at, k, side: sideOf(k), ...(lost ? { lost } : {}) })];
    });
    for (const s of /** @type {const} */ ([0, 1])) if (fell.some((x) => x.side === s) && this.down.slice(s * 4, s * 4 + 4).every(Boolean)) fell.push({ id: "wipe", t: at, k: null, side: s });
    if (fell.length) this.list = [...this.list, ...fell].sort((a, b) => a.t - b.t).slice(-MOST);
  }
  /** A part seen again, or a pause: who is down and whose special is ready, and nothing new to tell. */
  seen(now) {
    if (this.last === null || Math.abs(now.t - this.last) > CUT) this.join(now);
    this.last = now.t;
    this.objective(now, () => {});
    for (let k = 0; k < 8; k++) {
      const e = this.each[k], lit = !now.down[k] && now.shine[k] > PALE;
      e.dead = now.down[k] ? e.dead + 1 : 0;
      e.up = now.down[k] ? 0 : e.up + 1;
      if (e.dead > 1) this.down[k] = true;
      else if (e.up > 1) this.down[k] = false;
      e.shine = lit ? e.shine + 1 : 0;
      e.dull = lit ? 0 : e.dull + 1;
      if (lit && e.shine === 1) e.since = now.t;
      this.ready[k] = !this.down[k] && (e.shine > 1 || (this.ready[k] && e.dull < 2));
      e.said = this.ready[k];
    }
  }
  /** What happened up to that moment of the match, the latest last. @param {number} t seconds from the clock's 0:00 @param {number} n how many at most */
  upTo(t, n) {
    return this.list.filter((x) => x.t <= t + 0.3).slice(-n);
  }
  /** Who has the objective, and who is ahead: three pictures in a row. */
  objective(now, say) {
    const may = this.may, [a, b] = now.hold ?? [null, null], hold = a === b ? null : a ? 0 : 1;
    may.n = hold === may.hold ? may.n + 1 : 1;
    may.hold = hold;
    if (may.n >= 3 && hold !== this.holds) {
      if (hold !== null) say("hold", null, hold);
      else if (this.holds !== null) say("free", null, this.holds);
      this.holds = hold;
    }
    const [x, y] = now.counts, lead = x < 0 || y < 0 ? undefined : x === y ? null : x < y ? 0 : 1;
    if (lead === undefined) return;
    may.m = lead === may.lead ? may.m + 1 : 1;
    may.lead = lead;
    if (may.m < 3 || lead === null || lead === this.leads) return;
    // The first points of a match are not an overtaking.
    if (this.leads !== null) say("lead", null, lead);
    this.leads = lead;
  }
}
