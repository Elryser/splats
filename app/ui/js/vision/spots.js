// Where each of the eight is at one moment of a match (1.9.8), from everything its recordings said: the way of whoever films (trail.js), whom the opened map showed and where they fell
// (sightings.js). Nobody is put where nobody saw them, and a place that may be far off is said to be so.
import { whereAt } from "../plans.js";
import { onTrail } from "./trail.js";

/** How far off the way of whoever films may be, in lines of the range (it is about what it says, see trail.js): for the place to be theirs, for it to be drawn as a line, to say who is around them, and to be shown
 * at all, with a circle that says how far around it may be (1.9.8). A stage is about twenty lines long. */
const SURE = 1.6, DRAWN = 2.4, NEAR = 2.6, SHOWN = 3.6;
/** Seconds after which the last place somebody was seen says nothing any more; the same for somebody nobody could name; what was seen in the same picture. */
const GONE = 14, BRIEF = 2.6, SAME = 0.25;
/** Where a way stops, whoever films is still there for that long, in seconds (1.9.8): while a match goes on it is read a moment after the picture, and the thread breaks for an instant each time the clock is
 * hidden. How much further off each second, in lines of the range. */
const HOLDS = 1.2, DRIFTS = 0.26;
/** Whoever is followed is shown that much late while the match goes on: their way is read by then, and never stops. */
const LATE = 0.5;
/** Whoever is splatted is about that far of the reach of the weapon. */
const PART = 0.7;
/** Lines of the range up to which somebody is close; and how old a place may be to say who is around, in seconds. */
const CLOSE = 2, FRESH = 6;

/** @typedef {{ x: number, y: number, look?: number, sure: boolean, down: boolean, read: boolean, ago: number, wide?: number }} Spot `sure`: false for about there, or a while ago; `ago`: seconds since they were seen
 * there; `wide`: how far around it may be, on the plan, for somebody who is only about there */
export class Spots {
  /**
   * @param {{ film: any, trails: Record<string, number[][]> | null | undefined, line: number, base: [number, number][], ours?: number, me?: number | null, views?: { who: number | string, eyes?: any }[], reach?: (k: number) => number }} o
   * `trails`: the ways by player, and by `s` and the player whose recording it is, whom their map showed; `line`: one line of the range on this plan; `ours`: 1 when the places 0 to 3 start at the other end;
   * `me`: whose eyes `film.eyes` are; `reach`: how far the weapon of a place goes, on the plan
   */
  constructor({ film, trails, line, base, ours = 0, me = null, views = [], reach = () => 2 * line }) {
    const mx = base[0][0] + base[1][0], my = base[0][1] + base[1][1], turn = (/** @type {number[]} */ l) => (ours ? l.map((v, i) => (i % 5 === 1 ? Math.round(mx * 10) - v : i % 5 === 2 ? Math.round(my * 10) - v : i % 5 === 3 ? (v + 180) % 360 : v)) : l);
    this.film = film;
    this.line = line;
    this.reach = reach;
    /** @type {(number[][] | null)[]} */
    this.ways = film.who.map((/** @type {number | null} */ ord) => (ord !== null && trails?.[ord]?.length ? trails[ord].map(turn) : null));
    const rows = film.who.flatMap((/** @type {number | null} */ ord) => (ord === null ? [] : trails?.[`s${ord}`] ?? [])).map((/** @type {number[]} */ [t, who, x, y, fell]) => ({ t: t / 10, who, x: (ours ? Math.round(mx * 10) - x : x) / 10, y: (ours ? Math.round(my * 10) - y : y) / 10, fell }));
    /** As they are put by hand, and read. @type {[number, number, number, number, number][]} */
    this.puts = rows.flatMap((/** @type {any} */ r) => {
      const k = film.who.indexOf(r.who);
      return k < 0 || r.who < 0 ? [] : [[r.t - (r.fell ? 0.05 : 0), k, r.x, r.y, 1]];
    });
    this.some = rows.filter((/** @type {any} */ r) => r.who < 0).sort((/** @type {any} */ a, /** @type {any} */ b) => a.t - b.t);
    // Whoever films splatted somebody: about where, when they were known to be somewhere themself. @type {[number, number, number, number, number][]}
    this.near = this.ways.flatMap((w, k) => {
      const ord = film.who[k], kills = !w ? [] : (ord === me && film.eyes ? film.eyes : views.find((x) => x.who === ord)?.eyes)?.kills ?? [], far = reach(k) * PART;
      return kills.flatMap((/** @type {[number, number | null]} */ [t, who]) => {
        const p = onTrail(w, t), fall = who === null ? null : film.down[who]?.find((/** @type {[number, number]} */ [a]) => Math.abs(a - t) < 1.5);
        return p && fall && p.wide < SURE * line ? [[fall[0] - 0.05, who, p.x + Math.cos((p.look * Math.PI) / 180) * far, p.y + Math.sin((p.look * Math.PI) / 180) * far, 1]] : [];
      });
    });
  }
  /** Where a way is at one moment, or where it stopped just before. @param {number[][]} w @param {number} s */
  #way(w, s) {
    const on = onTrail(w, s);
    if (on) return { ...on, ago: 0 };
    const l = w.findLast((x) => x[x.length - 5] / 10 <= s), end = l ? l[l.length - 5] / 10 : 0, p = l && s - end <= HOLDS ? onTrail([l], end) : null;
    return p && { ...p, wide: p.wide + DRIFTS * this.line * (s - end), ago: s - end };
  }
  /** The same while the match goes on (1.9.8): whoever is down now is so until the film ends. @param {number} k @param {number} s the second of the match on the picture @param {number | null} me whoever is followed @returns {Spot | null} */
  live(k, s, me) {
    const now = Math.min(s, this.film.len - 0.05), fell = this.film.down[k].some((/** @type {[number, number]} */ [a, b]) => now >= a && now < b);
    return (k === me && !fell && this.at(k, s - LATE)) || this.at(k, now);
  }
  /** @param {number} k one of the eight places @param {number} s second of the match @returns {Spot | null} */
  at(k, s) {
    const { film, line } = this, w = this.ways[k], fell = film.down[k].find((/** @type {[number, number]} */ [a, b]) => s >= a && s < b), on = w && !fell ? this.#way(w, s) : null, spot = (/** @type {NonNullable<ReturnType<typeof onTrail>> & { ago?: number }} */ p, down = false) => (p.wide <= SHOWN * line ? { x: p.x, y: p.y, ...(down ? {} : { look: p.look }), sure: p.wide < SURE * line, down, read: true, ago: p.ago ?? 0, ...(p.wide < SURE * line ? {} : { wide: p.wide }) } : null);
    if (on && on.wide <= SHOWN * line) return spot(on);
    const p = whereAt(film, /** @type {any} */ (this.puts), k, s, [0, 0]);
    if (p) return p.down || s - p.at <= GONE ? { x: p.x, y: p.y, sure: p.sure, down: p.down, read: true, ago: p.down ? 0 : s - p.at } : null;
    if (!fell) return null;
    const end = w && (onTrail(w, fell[0] - 0.2) ?? onTrail(w, fell[0] - 1));
    if (end) return spot(end, true);
    const about = whereAt(film, /** @type {any} */ (this.near), k, s, [0, 0]);
    return about?.down ? { x: about.x, y: about.y, sure: false, down: true, read: true, ago: 0 } : null;
  }
  /** The way of whoever films, in the parts that are known well enough to be drawn. @param {number} k @returns {number[][][]} */
  paths(k) {
    const most = DRAWN * this.line * 10;
    /** @type {number[][][]} */
    const out = [];
    for (const l of this.ways[k] ?? []) {
      let now = null;
      for (let i = 0; i < l.length; i += 5) {
        if (l[i + 4] > most) now = null;
        else if (now) now.push([l[i + 1] / 10, l[i + 2] / 10]);
        else out.push(now = [[l[i + 1] / 10, l[i + 2] / 10]]);
      }
    }
    return out.filter((d) => d.length > 1);
  }
  /** Those the map showed a moment ago and nobody could name. @param {number} s @returns {{ x: number, y: number, side: 0 | 1, old: boolean, ago: number }[]} */
  strangers(s) {
    const last = this.some.findLast((/** @type {any} */ r) => r.t <= s + 0.05);
    if (!last || s - last.t > BRIEF) return [];
    return this.some.filter((/** @type {any} */ r) => r.t <= last.t && r.t > last.t - SAME).map((/** @type {any} */ r) => ({ x: r.x, y: r.y, side: /** @type {0 | 1} */ (r.who === -1 ? 0 : 1), old: s - last.t > BRIEF / 2, ago: Math.max(0, s - last.t) }));
  }
  /**
   * Who of the other side is around somebody, the closest first: which way from where they look, and how close. @param {number} k the place of whoever is followed @param {number} s
   * @returns {{ k: number | null, way: "ahead" | "right" | "behind" | "left" | null, far: "close" | "reach" | "away", ago: number, d: number }[] | null} null while nobody knows where they are; `k`: null for somebody
   * nobody could name; `reach`: one of the two can hit the other from there
   */
  around(k, s) {
    const me = this.at(k, s);
    if (!me || me.down || (me.wide === undefined ? !me.sure : me.wide > NEAR * this.line)) return null;
    const side = k < 4 ? 0 : 1, one = (/** @type {number | null} */ foe, /** @type {{ x: number, y: number, ago: number }} */ p) => {
      const d = Math.hypot(p.x - me.x, p.y - me.y), turn = me.look === undefined ? null : ((((Math.atan2(p.y - me.y, p.x - me.x) * 180) / Math.PI - me.look) % 360) + 540) % 360 - 180, reach = Math.max(this.reach(k), foe === null ? 0 : this.reach(foe));
      return { k: foe, way: turn === null ? null : Math.abs(turn) <= 45 ? /** @type {const} */ ("ahead") : Math.abs(turn) >= 135 ? /** @type {const} */ ("behind") : turn > 0 ? /** @type {const} */ ("right") : /** @type {const} */ ("left"), far: d <= CLOSE * this.line ? /** @type {const} */ ("close") : d <= reach ? /** @type {const} */ ("reach") : /** @type {const} */ ("away"), ago: p.ago, d };
    };
    return [...[0, 1, 2, 3].flatMap((i) => {
      const foe = (1 - side) * 4 + i, p = this.at(foe, s);
      return p && !p.down && p.ago <= FRESH ? [one(foe, p)] : [];
    }), ...this.strangers(s).filter((p) => p.side !== side).map((p) => one(null, p))].sort((a, b) => a.d - b.d);
  }
}
