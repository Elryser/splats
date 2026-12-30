// Where everybody is while a match is being watched (1.9.8): the same as for a recording (sightings.js, trail.js), little by little. Each time the map is open on the picture it says where the
// mates are, where the opponents it shows are and where each one fell; between two of them the way of whoever is followed goes on from the pictures alone, as long as it is worth something.
import { layPlan, shapeOf } from "./open_map.js";
import { cardsIn } from "./names.js";
import { Sightings, spotsOf } from "./sightings.js";
import { groundOf, livesOf, packed, trailOf } from "./trail.js";

/** Steps before the clock was found to be hidden: the map was already opening. */
const LATE = 0.7;
/** Seconds after the end of a life when its way is written for good: the cross that says where it ended is seen by then, or never. */
const DONE = 9;

/** @typedef {{ no: number, rule: string, info: any, shapes: Record<string, string> }} Plan */
export class LiveSpots {
  constructor() {
    /** @type {Plan & { ground: any, base: [number, number][] } | null} */
    this.plan = null;
    /** @type {Sightings | null} */
    this.sight = null;
    /** @type {any} */
    this.film = null;
    /** Whose eyes these are, by place; null for a cast, or while nobody knows. @type {number | null} */
    this.place = null;
    /** @type {any[]} */
    this.steps = [];
    /** The ways of the lives that are over, by their beginning. @type {Map<number, number[][]>} */
    this.over = new Map();
    this.busy = false;
    /** When the clock was hidden, and when it came back: the map may have been open. @type {number[]} */
    this.veils = [];
    this.veiled = false;
    /** The last picture that came while a stage was being looked for. @type {ArrayLike<number> | null} */
    this.later = null;
    /** The last one that came while another was worked out. @type {{ px: ArrayLike<number>, t: number } | null} */
    this.next = null;
  }
  /** The film so far, and whose eyes these are. @param {any} film @param {number | null} place */
  update(film, place) {
    if (place !== this.place) this.over.clear();
    this.film = film;
    this.place = place;
    if (this.sight) Object.assign(this.sight, { film, place, shape: this.#shape() });
  }
  /** @param {Plan} p the stage and the mode, once they are known */
  on(p) {
    if (this.plan?.no === p.no && this.plan.rule === p.rule) return;
    const looks = this.plan?.no === p.no ? this.sight?.looks ?? [] : [];
    this.plan = { ...p, ground: groundOf(p.shapes, p.info), base: p.info.rules[p.rule].base };
    this.over.clear();
    this.sight = new Sightings({ film: this.film, place: this.place, shape: this.#shape() });
    this.sight.looks = looks;
  }
  /** A player's own start is on the left of their map. */
  #shape() {
    const { no, shapes, info, base } = /** @type {NonNullable<typeof this.plan>} */ (this.plan), side = this.place !== null && this.place > 3;
    return shapeOf(no, shapes, info, side ? [base[1], base[0]] : base);
  }
  /** The map is open. One picture at a time, then the last one that came meanwhile: it may be open for less than a second, and it shows the most at its end. @param {ArrayLike<number>} px 1280 x 720 @param {number} t second of the match @param {() => Promise<void>} [rest] @returns {Promise<boolean>} whether something new is known */
  async open(px, t, rest) {
    if (!this.sight || !this.film) return false;
    if (this.busy) return this.next = { px, t }, false;
    this.busy = true;
    try {
      let fits = await this.sight.see(px, t, rest);
      while (this.next) {
        const { px, t } = this.next;
        this.next = null;
        fits = await this.sight.see(px, t, rest) || fits;
      }
      return fits;
    } finally {
      this.busy = false;
      this.next = null;
    }
  }
  /** The stage told by its opened map, when nothing else did. The first picture may show it while it still comes in: the last one that came meanwhile is then looked at. @param {ArrayLike<number>} px
   * @param {() => Promise<import("./open_map.js").Shape[]>} shapes all of them @param {() => Promise<void>} [rest] @returns {Promise<number | null>} */
  async stage(px, shapes, rest) {
    if (this.busy) return this.later = px, null;
    this.busy = true;
    try {
      const all = await shapes();
      for (let now = /** @type {ArrayLike<number> | null} */ (px); now;) {
        const kind = cardsIn(now)?.kind, no = kind ? (await layPlan(now, kind, all, rest))?.no : null;
        if (no) return no;
        now = this.later;
        this.later = null;
      }
      return null;
    } finally {
      this.busy = false;
      this.later = null;
    }
  }
  /** One step of the eye. @param {any} s */
  step(s) {
    this.steps.push(s);
    if (this.veiled) this.veils.push(s.t);
    this.veiled = false;
  }
  /** The clock is hidden: what was measured just before was no way walked. @param {number} t */
  hidden(t) {
    this.veils.push(t);
    this.veiled = true;
    while (this.steps.length && this.steps.at(-1).t > t - LATE) this.steps.pop();
  }
  /** What is known so far, as it is kept with a film: the way of whoever is followed, and whom the map showed. @returns {Record<string, number[][]>} */
  trails() {
    const { plan, sight, film, place } = this;
    if (!plan || !sight || !film) return {};
    const got = sight.end(), rows = spotsOf(got, film.who), mine = place ?? 0;
    if (place === null || !this.steps.length) return rows.length ? { [`s${mine}`]: rows } : {};
    const u = plan.ground.unit, [a, b] = place < 4 ? plan.base : [plan.base[1], plan.base[0]], centre = /** @type {[number, number]} */ ([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
    const known = [...got.me, ...got.falls.filter((f) => f.k === place)].map((p) => ({ t: p.t, x: p.x / u, y: p.y / u, look: null, wide: 1, fan: 3 })).sort((x, y) => x.t - y.t), seats = got.seats.map((s) => ({ t: s.t, sure: s.sure, places: s.places.map((p) => ({ x: p.x / u, y: p.y / u })) }));
    /** @type {number[][]} */
    const way = [];
    for (const life of livesOf(film, place)) {
      const [from, to] = life;
      let had = this.over.get(from);
      if (!had) {
        had = packed(trailOf({ opens: [...this.veils, ...sight.looks.map((l) => l.t)], ground: plan.ground, base: a, centre, lives: [life], steps: this.steps.filter((s) => s.t > from && s.t <= to), known: known.filter((k) => k.t >= from - 1 && k.t <= to + 1), seats: seats.filter((s) => s.t > from - 6 && s.t <= to) }));
        if (film.len > to + DONE) this.over.set(from, had);
      }
      way.push(...had);
    }
    return { [mine]: way, [`s${mine}`]: rows };
  }
}
