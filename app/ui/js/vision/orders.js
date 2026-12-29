// What a team should do now (1.9.8): one thing at a time, the most pressing first, from what the picture says for sure. How many stand on each side and for how long, whose specials are ready,
// whose the objective is, how much time is left. The same few rules a coach repeats: go while they are fewer, wait while you are, use specials together, stay alive when the clock plays for you.
import { alive, left } from "./facts.js";

/** Seconds somebody is away for, before the match itself has said it; how many falls it takes for that. */
const AWAY = 8, TOLD = 3;
/** Under this many seconds before the first of them is back, being more is worth nothing any more. */
const SHORT = 2;
/** The end of a match, in seconds. */
const END = 30;
/** How long a line stays when nothing more pressing happens. */
const STAYS = 3;

const inside = (/** @type {[number, number][] | undefined} */ l, /** @type {number} */ t) => (l ?? []).some(([a, b]) => t >= a && t <= b);

/** @typedef {{ say: string, act: string, v: { us?: number, them?: number, sec?: number, who?: number | number[], n?: number }, press: 0 | 1 | 2 }} Order `say`, `act`: the words of the situation and of what to do about it; `who`: places; `press`: 2 comes at once */
/**
 * @param {import("./facts.js").Film} film as it is so far @param {0 | 1} side whose team @param {number} s second of the match @param {{ rule: string | null, total: number }} o `total`: seconds a match of this mode lasts
 * @returns {Order}
 */
export function orderNow(film, side, s, { rule, total }) {
  // Of a match that goes on, the last thing that is known: whoever is down now is so until the film ends.
  const at = Math.min(s, film.len - 0.05), other = /** @type {0 | 1} */ (1 - side), us = alive(film, side, at), them = alive(film, other, at), key = rule ?? "zones";
  const long = film.down.flat().filter(([a, b]) => b < film.len - 1 && b - a > 3).map(([a, b]) => b - a).sort((a, b) => a - b), away = long.length >= TOLD ? long[long.length >> 1] : AWAY;
  /** Who of a side is back first, and in how long. */
  const back = (/** @type {0 | 1} */ x) => [0, 1, 2, 3].flatMap((i) => {
    const k = x * 4 + i, d = film.down[k].find(([a, b]) => at >= a && at < b);
    return d ? [{ k, sec: Math.max(1, Math.round(d[0] + away - s)) }] : [];
  }).sort((a, b) => a.sec - b.sec)[0] ?? null;
  const theirs = back(other), ours = back(side), holds = inside(film.hold?.[side], at), held = inside(film.hold?.[other], at), objective = `${holds ? "push" : "take"}.${key}`;
  const ready = (/** @type {0 | 1} */ x) => [0, 1, 2, 3].map((i) => x * 4 + i).filter((k) => inside(film.ready[k], at) && !film.down[k].some(([a, b]) => at >= a && at < b));
  const more = us - them, time = total - s, points = [left(film, side, at), left(film, other, at)];
  if (more >= 2 && us >= 3 && theirs && theirs.sec >= SHORT) return { say: them ? "more" : "none", act: objective, v: { us, them, sec: theirs.sec }, press: 2 };
  if (more <= -2 && ours) return { say: "less", act: "back", v: { us, them, sec: ours.sec, who: ours.k }, press: 2 };
  if (time > 0 && time <= END && points[0] !== null && points[1] !== null && points[0] !== points[1]) return { say: "end", act: points[0] < points[1] ? "clock" : "all", v: { sec: Math.ceil(time) }, press: 1 };
  if (more === 1 && us >= 2 && theirs && theirs.sec >= SHORT) return { say: "more", act: objective, v: { us, them, sec: theirs.sec }, press: 1 };
  if (more === -1 && ours && ours.sec >= SHORT) return { say: "less", act: "wait", v: { us, them, sec: ours.sec, who: ours.k }, press: 1 };
  const mine = ready(side), foes = ready(other);
  if (mine.length >= 2 && !holds) return { say: "ready", act: "together", v: { who: mine }, press: 0 };
  if (foes.length >= 2) return { say: "theirs", act: "spread", v: { n: foes.length }, press: 0 };
  if (held) return { say: "held", act: "retake", v: {}, press: 0 };
  if (holds) return { say: "holding", act: "hold", v: {}, press: 0 };
  return { say: "even", act: "ink", v: {}, press: 0 };
}

/** The line of one team, long enough on the page to be read. */
export class Orders {
  constructor() {
    /** @type {{ order: Order, since: number } | null} */
    this.now = null;
  }
  /** @param {import("./facts.js").Film} film @param {0 | 1} side @param {number} s @param {{ rule: string | null, total: number }} o @returns {Order} */
  next(film, side, s, o) {
    const order = orderNow(film, side, s, o), had = this.now;
    // The same line, or another picture of the match altogether: its numbers go on.
    if (!had || s < had.since || (had.order.say === order.say && had.order.act === order.act)) this.now = { order, since: had && s >= had.since && had.order.say === order.say ? had.since : s };
    else if (s - had.since >= STAYS || order.press > had.order.press + 1 || (order.press === 2 && had.order.press < 2)) this.now = { order, since: s };
    return /** @type {{ order: Order }} */ (this.now).order;
  }
}
