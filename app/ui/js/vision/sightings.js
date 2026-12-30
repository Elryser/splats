// Who was where, from one opened map to the next (1.9.8): the player themself, the three mates their map points at, and a cross where each one fell, theirs and the others'. The film says
// who was down and when: a cross that is there for as long as one player waits to come back is where that one fell.
import { boxOf, chosenOn, layPlan, marksOn, matesOn, stillLaid, toPlan, viewOf } from "./open_map.js";
import { cardsIn } from "./names.js";

/** The plan laid before still holds when its lines are at least this much on those of the picture: while the map opens, it moves. */
const HOLDS = 0.72;
/** Two marks are of the same player up to that many dots; a start is this many units wide, and nobody falls there. */
const SAME = 17, START = 26;
/** How far a player goes in a second at most, on the plan, and how far off a place may be; a place nothing confirms has to be this clear. */
const SPEED = 62, OFF = 12, ALONE = 150, NEXT = 1.4;
/** Two looks this far apart are at two openings; a map that stays open, as in a cast, is taken by parts this long; two crosses this close are one. */
const APART = 3, LONG = 10, CROSS = 9;
/** What a picture costs when it does not fit: a cross while that player is up, none while they are down; a cross that is nobody's, a fall whose cross nobody saw; how close to a fall or a return
 * nothing is said; and how much worse any other share has to be. */
const GHOST = -3.5, MISSED = -1.8, NOBODY = -2.5, ALONG = -0.8, EDGE = 0.35, SURE = 1.2;
/** Seconds a cross stays, measured: it goes before the player is back. */
const STAYS = 6.5;

/** @typedef {{ t: number, x: number, y: number }} Seen a place on the plan, in its own units */
/** @typedef {{ t: number, x: number, y: number, side: 0 | 1, down: boolean }} Mark */

/** Whether somebody can have been at both. @param {Seen} p @param {Seen} q */
const goes = (p, q) => q.t !== p.t && Math.hypot(q.x - p.x, q.y - p.y) <= OFF + SPEED * Math.abs(q.t - p.t);
/** What the pictures just before and just after say, next to the i-th; in the order of time, for a cast has hundreds of them. @template {Seen} T @param {T[]} l @param {number} i @returns {T[]} */
function around(l, i) {
  const out = [];
  let a = i, b = i;
  while (a > 0 && l[i].t - l[a - 1].t <= NEXT) a--;
  while (b < l.length - 1 && l[b + 1].t - l[i].t <= NEXT) b++;
  for (let j = a; j <= b; j++) if (j !== i) out.push(l[j]);
  return out;
}

/**
 * What the opened map said, as it is kept: when, who, where, and 1 where they fell; somebody nobody could name is -1 on the side of the places 0 to 3, -2 on the other.
 * @param {ReturnType<Sightings["end"]>} got @param {(number | null)[]} who the player of each place @returns {number[][]}
 */
export function spotsOf(got, who) {
  const row = (/** @type {number} */ k, /** @type {Seen} */ p, /** @type {0 | 1} */ fell) => [Math.round(p.t * 10), k, Math.round(p.x * 10), Math.round(p.y * 10), fell], of = (/** @type {number} */ k) => who[k] ?? null;
  return [...[...got.mates].flatMap(([k, l]) => (of(k) === null ? [] : l.map((p) => row(/** @type {number} */ (of(k)), p, 0)))), ...got.falls.flatMap((f) => (of(f.k) === null ? [] : [row(/** @type {number} */ (of(f.k)), f, 1)])), ...got.some.map((p) => row(p.side ? -2 : -1, p, 0))].sort((a, b) => a[0] - b[0]);
}

export class Sightings {
  /** @param {{ film: { len: number, down: [number, number][][], ink: (number[] | null)[] | null }, place: number | null, shape: import("./open_map.js").Shape }} o `place`: whose recording it is, by place */
  constructor({ film, place, shape }) {
    this.film = film;
    this.place = place;
    this.shape = shape;
    /** @type {import("./open_map.js").Fit | null} */
    this.fit = null;
    /** Every look at an opened map; `chosen`: the mate they are about to jump to, by card. @type {{ t: number, kind: "own" | "cast", mates: ((Seen & { clear: number }) | null)[], marks: Mark[], chosen?: 0 | 1 | 2 | null }[]} */
    this.looks = [];
  }
  /** One picture. @param {ArrayLike<number>} px RGBA, 1280 x 720 @param {number} t second of the match @param {() => Promise<void>} [rest] @returns {Promise<boolean>} whether the map was open, and understood */
  async see(px, t, rest) {
    const kind = cardsIn(px)?.kind, ink = this.film.ink;
    if (!kind || !ink?.[0] || !ink[1]) return false;
    let fit = this.fit?.kind === kind && stillLaid(px, this.fit, this.shape) >= this.fit.lines * HOLDS ? this.fit : null;
    if (!fit) {
      fit = await layPlan(px, kind, [this.shape], rest);
      if (!fit) return false;
      if (!this.fit || this.fit.kind !== kind || fit.lines > this.fit.lines) this.fit = fit;
    }
    const { lay } = fit, on = (/** @type {{ x: number, y: number }} */ m) => {
      const [x, y] = toPlan(lay, m.x, m.y);
      return { t, x, y };
    }, view = viewOf(px, kind, boxOf(fit, this.shape)), marks = marksOn(view, /** @type {any} */ (ink)), found = kind === "own" ? matesOn(view, marks) : [];
    this.looks.push({ t, kind, chosen: kind === "own" ? chosenOn(px) : null, mates: found.map((m) => m && { ...on(m), clear: m.clear }), marks: marks.filter((m) => m.down || !found.some((f) => f && Math.hypot(f.x - m.x, f.y - m.y) < SAME)).map((m) => ({ ...on(m), side: m.side, down: m.down })).filter((m) => this.out(m)) });
    return true;
  }

  /** Out on the stage: not at one of the two starts, nor behind it, where the game draws its own signs. @param {{ x: number, y: number }} m */
  out({ x, y }) {
    const [[ax, ay], [bx, by]] = this.shape.base, d = Math.hypot(bx - ax, by - ay), far = ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / d;
    return far > 0 && far < d && Math.hypot(x - ax, y - ay) > START && Math.hypot(x - bx, y - by) > START;
  }

  /** What all of it says. @returns {{ me: Seen[], mates: Map<number, Seen[]>, falls: (Seen & { k: number })[], some: (Seen & { side: 0 | 1 })[], seats: { t: number, places: Seen[], sure: boolean }[] }} `t` of a fall: when it was;
   * `some`: those the map showed and nobody can name, the opponents of a player's own map, everybody else on the one of whoever comments; `seats`: where the mates were at each look, for whoever jumps to one of them, or the one they chose */
  end() {
    const { film, place } = this, looks = [...this.looks].sort((a, b) => a.t - b.t), side = place === null ? 0 : place < 4 ? 0 : 1, four = [0, 1, 2, 3].map((i) => side * 4 + i), others = place === null ? [] : four.filter((k) => k !== place), up = (/** @type {number} */ k, /** @type {number} */ t) => !film.down[k].some(([a, b]) => t >= a && t < b);
    /** @type {Map<number, Seen[]>} */
    const mates = new Map();
    others.forEach((k, i) => {
      const l = looks.flatMap((o) => (o.mates[i] && up(k, o.t) ? [/** @type {Seen & { clear: number }} */ (o.mates[i])] : []));
      // What the picture just before or after says as well; with none so close, what is clear enough.
      const sure = l.filter((p, i) => {
        const by = around(l, i);
        return by.length ? by.some((q) => goes(p, q)) : p.clear > ALONE;
      });
      if (sure.length) mates.set(k, sure.map(({ t, x, y }) => ({ t, x, y })));
    });
    const steady = (/** @type {Seen[]} */ l) => l.filter((p, i) => around(l, i).some((q) => goes(p, q)));
    // Of their own team, whoever is up and is none of the three.
    const me = place === null ? [] : steady(looks.flatMap((o) => (o.kind === "own" && up(place, o.t) ? o.marks.filter((m) => !m.down && m.side === side).map(({ x, y }) => ({ t: o.t, x, y })) : [])));
    const some = [0, 1].flatMap((s) => steady(looks.flatMap((o) => {
      const named = o.kind === "own" && place !== null && s === side;
      return named ? [] : [...o.marks.filter((m) => !m.down && m.side === s), ...(o.kind === "own" && s === side ? o.mates.filter((m) => m !== null) : [])].map(({ x, y }) => ({ t: o.t, x, y }));
    })).map((p) => ({ ...p, side: /** @type {0 | 1} */ (s) })));
    const seats = looks.flatMap((o) => {
      const near = (/** @type {Seen[] | undefined} */ l) => l?.findLast((p) => p.t <= o.t && p.t > o.t - NEXT) ?? [], one = typeof o.chosen === "number" ? [near(mates.get(others[o.chosen]))].flat() : [], places = one.length ? one : [...mates.values()].flatMap(near);
      return places.length ? [{ t: o.t, places, sure: one.length > 0 }] : [];
    });
    return { me, mates, falls: this.falls(), some, seats };
  }
  /** Whose each cross is: at every opening, the shares of the crosses among those who were down that fit best what was seen, picture after picture. */
  falls() {
    const { film, looks } = this;
    /** @type {(typeof looks)[]} */
    const openings = [];
    for (const l of [...looks].sort((a, b) => a.t - b.t)) {
      if (l.t - (openings.at(-1)?.at(-1)?.t ?? -99) > APART || l.t - (openings.at(-1)?.[0].t ?? l.t) > LONG) openings.push([]);
      /** @type {typeof looks} */ (openings.at(-1)).push(l);
    }
    /** @type {(Seen & { k: number, v: number })[]} */
    const all = [];
    for (const o of openings) for (const side of [0, 1]) {
      /** @type {{ x: number, y: number, at: Set<number> }[]} */
      const crosses = [];
      for (const l of o) for (const m of l.marks) {
        if (!m.down || m.side !== side) continue;
        const c = crosses.find((q) => Math.hypot(q.x - m.x, q.y - m.y) < CROSS), n = (c?.at.size ?? 0) + 1;
        if (c) c.x += (m.x - c.x) / n, c.y += (m.y - c.y) / n, c.at.add(l.t);
        else crosses.push({ x: m.x, y: m.y, at: new Set([l.t]) });
      }
      const few = crosses.sort((p, q) => q.at.size - p.at.size).slice(0, 7), down = [0, 1, 2, 3].flatMap((i) => film.down[side * 4 + i].map(([a, b]) => ({ k: side * 4 + i, a, b: Math.min(b, a + STAYS) })).filter(({ a, b }) => b > o[0].t && a < o[o.length - 1].t));
      const fits = few.map((c) => down.map(({ a, b }) => o.reduce((n, { t }) => {
        // The strip and the map do not change at the very same moment.
        if (Math.abs(t - a) < EDGE || Math.abs(t - b) < EDGE) return n;
        const is = t > a && t < b, seen = c.at.has(t);
        return n + (is === seen ? 0 : seen ? GHOST : MISSED);
      }, 0)));
      // Whose a cross can be at all: one that fits worse than nobody is never theirs.
      const may = fits.map((l) => l.flatMap((v, j) => (v > NOBODY + ALONG ? [j] : [])));
      /** The best share from the i-th cross on, without giving the cross `not` its fall. @type {(i: number, not: number, to: number[]) => { v: number, to: number[] }} */
      const share = (i, not, to) => {
        if (i === few.length) return { v: ALONG * (down.length - to.filter((j) => j >= 0).length), to };
        let best = share(i + 1, not, [...to, -1]);
        best = { v: best.v + NOBODY, to: best.to };
        for (const j of may[i]) {
          if (to.includes(j) || (i === not && j === given[i])) continue;
          const r = share(i + 1, not, [...to, j]), v = r.v + fits[i][j];
          if (v > best.v) best = { v, to: r.to };
        }
        return best;
      };
      /** @type {number[]} */
      let given = [];
      const best = share(0, -1, []);
      given = best.to;
      best.to.forEach((j, i) => {
        const v = j < 0 ? 0 : best.v - share(0, i, []).v;
        if (v >= SURE) all.push({ t: down[j].a, x: few[i].x, y: few[i].y, k: down[j].k, v });
      });
    }
    // Seen at two openings: where it was the surest.
    return all.filter((f) => !all.some((g) => g !== f && g.k === f.k && g.t === f.t && (g.v > f.v || (g.v === f.v && all.indexOf(g) < all.indexOf(f))))).sort((a, b) => a.t - b.t).map(({ t, x, y, k }) => ({ t, x, y, k }));
  }
}
