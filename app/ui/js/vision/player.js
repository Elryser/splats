// One player followed from match to match (1.9.5): a pro in their own videos, somebody of a team in a tournament's cast, or yourself. Everything
// is counted so that films add up, and turned into rates only when there is enough of it to speak of a habit. What two players do differently is
// said in the order of how wide the gap is, in units of what usually separates two players.
import { deathsOf, fights, placeOf, specials, unseen } from "./facts.js";

/** @typedef {{ n: number, sec: number, gone: number, deaths: number, first: number, group: number, traded: number, out: number, specials: number, lost: number, held: number, heldN: number, ready: number, eyes: number, kills: number, paid: number, opens: number, opened: number }} Counts */
/** @typedef {{ deaths: number | null, kills: number | null, specials: number | null, life: number | null, held: number | null, lost: number | null, first: number | null, traded: number | null, out: number | null, paid: number | null, opens: number | null }} Rates */

const inside = (list, t, by) => list.some(([a]) => Math.abs(a - t) <= by);
/**
 * What one of the eight did in a film. @param {import("./facts.js").Film} film @param {number} ord
 * @param {{ gauge?: any[], kills: [number, number | null][] } | null} [eyes] their splats, when the picture was seen through their eyes
 * @returns {Counts | null} null when they were not told apart
 */
export function playerCounts(film, ord, eyes = null) {
  const k = placeOf(film, ord);
  if (k === null) return null;
  const own = k < 4 ? 0 : 1, side = own ? "them" : "us", d = deathsOf(film, ord), sp = specials(film, k), fs = fights(film), kills = eyes?.kills ?? [], theirs = fs.filter((f) => f.list[0].side !== own), sum = (l) => l.reduce((n, [a, b]) => n + b - a, 0);
  return {
    n: 1, sec: Math.round(film.len - unseen(film, 0, film.len)), gone: Math.round(sum(film.down[k])), deaths: d.length, first: d.filter((x) => x.first).length, group: fs.filter((f) => f[side] > 1 && f.list.some((x) => x.k === k)).length,
    traded: d.filter((x) => x.traded).length, out: d.filter((x) => x.us < x.them).length, specials: sp.n, lost: sp.lost, held: Math.round(sp.held.reduce((a, b) => a + b, 0) * 10) / 10, heldN: sp.held.length, ready: Math.round(sum(film.ready[k])),
    eyes: eyes ? Math.round(film.len) : 0, kills: kills.length, paid: kills.filter(([t]) => d.some((x) => x.t > t && x.t - t <= 5)).length,
    // The fights whose first fall is on the other side, and those where it was theirs to claim.
    opens: eyes ? theirs.filter((f) => inside(kills, f.from, 1.5)).length : 0, opened: eyes ? theirs.length : 0,
  };
}
/** @param {(Counts | null)[]} list @returns {Counts} */
export function addCounts(list) {
  const out = /** @type {any} */ ({ n: 0, sec: 0, gone: 0, deaths: 0, first: 0, group: 0, traded: 0, out: 0, specials: 0, lost: 0, held: 0, heldN: 0, ready: 0, eyes: 0, kills: 0, paid: 0, opens: 0, opened: 0 });
  for (const c of list) if (c) for (const k in out) out[k] += c[k];
  return out;
}

/** A match of five minutes, the measure of everything that is counted per match. */
export const FIVE = 300;
/** Cases before a share is said, and seconds before a rate is. */
const LEAST = 5, SEEN = 150;
/** @param {Counts} c @returns {Rates} deaths, splats and specials for five minutes; seconds; shares */
export function rates(c) {
  const five = (n, sec) => (sec >= SEEN ? Math.round((n / sec) * FIVE * 10) / 10 : null), share = (n, of, least = LEAST) => (of >= least ? Math.round((n / of) * 100) / 100 : null);
  return {
    deaths: five(c.deaths, c.sec), kills: c.eyes ? five(c.kills, c.eyes) : null, specials: five(c.specials, c.sec), life: c.sec >= SEEN ? Math.round((c.sec - c.gone) / (c.deaths + c.n)) : null,
    held: c.heldN >= LEAST ? Math.round((c.held / c.heldN) * 10) / 10 : null, lost: share(c.lost, c.specials), first: share(c.first, c.group), traded: share(c.traded, c.deaths), out: share(c.out, c.deaths),
    paid: share(c.paid, c.kills, 8), opens: share(c.opens, c.opened),
  };
}

/** What usually separates two players on each of them. */
const SPREAD = { deaths: 1.6, kills: 2.2, specials: 1, life: 13, held: 4, lost: 0.13, first: 0.17, traded: 0.17, out: 0.17, paid: 0.13, opens: 0.17 };
/** The order in which the pages show them; how high is good for the player, where it can be said. */
export const MEASURES = /** @type {(keyof Rates)[]} */ (["deaths", "kills", "specials", "life", "held", "lost", "first", "traded", "out", "paid", "opens"]);
export const SHARES = new Set(["lost", "first", "traded", "out", "paid", "opens"]);
/** Which way is better, where it can be said whatever the weapon: whom of the two to look at. */
const BETTER = { deaths: -1, kills: 1, specials: 1, life: 1, lost: -1, traded: 1, out: -1, paid: -1, opens: 1 };
/** From this many spreads on, a gap is worth a sentence. */
const WIDE = 0.8;
/** Where two players differ, the widest first. @param {Rates} him @param {Rates} you @returns {{ id: keyof Rates, a: number, b: number, up: boolean, best: 0 | 1 | null }[]} `up`: the first one has more of it; `best`: who does better, null when nobody can say */
export function gaps(him, you) {
  return MEASURES.flatMap((id) => {
    const a = him[id], b = you[id];
    return a === null || b === null || Math.abs(a - b) / SPREAD[id] < WIDE ? [] : [{ id, a, b, up: a > b, best: BETTER[id] ? /** @type {0 | 1} */ ((a - b) * BETTER[id] > 0 ? 0 : 1) : null, w: Math.abs(a - b) / SPREAD[id] }];
  }).sort((x, y) => y.w - x.w).map(({ w: _, ...x }) => x);
}
