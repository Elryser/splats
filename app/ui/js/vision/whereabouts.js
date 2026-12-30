// Where a player spends a match and where they fall (1.9.6), from their way on the plan (trail.js) and the part they have in the team: a back line that
// falls past the middle, a front line that stays home, three deaths in the same place, the same way out after each return. The way is an estimate, good
// to about two lines of the range: only what is larger than that is said.
import { livesOf, onTrail } from "./trail.js";

/** Of the way from one start to the other: up to here it is home, from there on it is theirs. */
export const HOME = 0.36, AWAY = 0.64;
/** Seconds between two looks, and those after a return that only bring the player back. */
const EVERY = 0.5, BACK = 7;
/** In lines of the range: how close is "the same place", "not moving", "the same way out"; and how long is a stay. */
const SAME = 2.4, STILL = 0.8, WAY = 1.7, STAY = 9;
/** How far off a place may be to count as time spent there, and as the place of a death, in lines of the range (1.9.8): it is said with the way. */
const LOOSE = 3.6, FELL = 2.4;
/** How far a way out is looked at, and what is needed to say anything. */
const OUT = 0.33, ENOUGH = 60;

/**
 * @param {number[][] | null | undefined} trail as it is kept @param {{ base: [number, number][], line: number }} plan the two starts, theirs last, and one line of the range on this plan
 * @param {{ len: number, down: [number, number][][] }} film @param {number} k their place
 */
export function whereabouts(trail, { base, line }, film, k) {
  const [a, b] = base, dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1;
  const on = (/** @type {any} */ q, most = LOOSE) => (q.wide > most * line ? null : { x: q.x, y: q.y, p: ((q.x - a[0]) * dx + (q.y - a[1]) * dy) / (d * d), s: ((q.x - a[0]) * dy - (q.y - a[1]) * dx) / d / line });
  let sec = 0, home = 0, mid = 0, away = 0;
  /** @type {{ from: number, to: number, p: number }[]} */
  const stays = [];
  /** @type {{ t: number, s: number }[]} */
  const ways = [];
  for (const [from, to] of livesOf(film, k)) {
    let out = false, stand = null;
    const left = () => {
      if (stand && stand.to - stand.from >= STAY && stand.p > 0.2) stays.push({ from: stand.from, to: stand.to, p: stand.p });
      stand = null;
    };
    for (let t = from + 0.5; t < to; t += EVERY) {
      const q = onTrail(trail, t), o = q && on(q);
      if (!o) {
        left();
        continue;
      }
      if (t - from > BACK) {
        sec += EVERY;
        if (o.p < HOME) home += EVERY;
        else if (o.p > AWAY) away += EVERY;
        else mid += EVERY;
      }
      if (!out && o.p >= OUT) {
        out = true;
        ways.push({ t, s: o.s });
      }
      if (stand && Math.hypot(o.x - stand.x, o.y - stand.y) < STILL * line) stand.to = t;
      else {
        left();
        stand = { x: o.x, y: o.y, p: o.p, from: t, to: t };
      }
    }
    left();
  }
  const falls = film.down[k].flatMap(([t]) => {
    const q = onTrail(trail, t - 0.3) ?? onTrail(trail, t - 1), o = q && on(q, FELL);
    return o ? [{ t, x: o.x, y: o.y, p: o.p }] : [];
  });
  const crowd = (list, near) => list.map((x) => list.filter((y) => near(x, y))).sort((x, y) => y.length - x.length)[0] ?? [];
  return { sec, home, mid, away, falls, stays, ways, spot: crowd(falls, (x, y) => Math.hypot(x.x - y.x, x.y - y.y) < SAME * line), path: crowd(ways, (x, y) => Math.abs(x.s - y.s) < WAY) };
}

/**
 * What it says about one player, for the part they have. @param {ReturnType<typeof whereabouts>} w @param {string | null} role
 * @returns {import("./coach.js").Finding[]}
 */
export function placeFindings(w, role) {
  /** @type {import("./coach.js").Finding[]} */
  const out = [];
  const say = (id, weight, v, times, good = false) => void (weight > 0 && out.push({ id, who: "you", good, theme: "place", weight, v, role, parts: times.slice(0, 8).map(({ t, to }) => ({ from: Math.max(0, t - 7), to: (to ?? t) + 2 })) }));
  const n = w.falls.length, past = w.falls.filter((x) => x.p > 0.55), pc = (x) => Math.round((100 * x) / w.sec);
  if (role === "back" && past.length >= 2 && past.length / n >= 0.4) say("farBack", 0.35 + past.length / n / 1.6, { n: past.length, of: n }, past);
  if (w.spot.length >= 3 && w.spot.length / n >= 0.34) say("sameSpot", 0.32 + w.spot.length / n / 1.4, { n: w.spot.length, of: n }, [...w.spot].sort((x, y) => x.t - y.t));
  if (w.path.length >= 5 && w.path.length / w.ways.length >= 0.75) say("sameWay", 0.2 + w.path.length / w.ways.length / 3, { n: w.path.length, of: w.ways.length }, w.path.map((x) => ({ t: x.t })));
  if (w.sec >= ENOUGH) {
    if ((role === "aggro" || role === "mid") && w.home / w.sec >= 0.42) say("homeStay", 0.2 + w.home / w.sec / 1.3, { p: pc(w.home) }, []);
    if (role === "aggro" && w.away / w.sec >= 0.3 && n <= w.sec / 32) say("deep", 0.25 + w.away / w.sec / 1.5, { p: pc(w.away) }, [], true);
    if (role !== "back" && w.stays.length >= 3) say("still", 0.22 + w.stays.length / 20, { n: w.stays.length, sec: STAY }, w.stays.map((x) => ({ t: x.from + 7, to: x.to })));
  }
  if (role === "back" && n >= 2 && !past.length && w.sec >= ENOUGH) say("backSafe", 0.4, { n }, [], true);
  return out;
}
