// The plans of the maps, seen from above (1.9.5). They are the work of Sunfish (まんぼう), who measured and drew each stage for each mode, and lets
// everybody use them for free with the name on them (CC BY-NC-SA 4.0): app/ui/plans/LICENSE.txt. SPLATS only changed their colours and their
// frame. Everything here counts in the plan's own units; `line` is one line of the practice range, so that a weapon's range can be drawn to scale.
import { namesFrom } from "./vision/stage_name.js";

let index = null;
const kept = new Map();
const get = async (file, dir = "plans") => {
  const r = await fetch(`${dir}/${file}.json`);
  if (!r.ok) throw new Error(`${dir} ${file}`);
  return r.json();
};

let named = null;
/** The names of the maps in every language of the game, as they are compared with a picture (1.9.7). */
export const stageNames = () => (named ??= get("stages", "names").then(namesFrom).catch((e) => {
  named = null;
  throw e;
}));

/** The number the game gives a stage, from SplatNet's id; null for one that is not a stage of the versus modes. @param {string | null | undefined} stageId */
export function stageNo(stageId) {
  try {
    return Number(/^VsStage-(\d+)$/.exec(atob(stageId ?? ""))?.[1]) || null;
  } catch {
    return null;
  }
}
export const stageIdOf = (no) => btoa(`VsStage-${no}`);

/** What is known of every plan: its frame, its scale, the two starts, and for each mode its states, its zones, the way of the tower. */
export const planIndex = () => (index ??= get("index").catch((e) => {
  index = null;
  throw e;
}));
/** Whether a stage has its plan, once the index is there. @returns {Promise<any>} its entry, or null */
export const planOf = async (no) => (no ? (await planIndex())[no] ?? null : null);
/** The shapes of one plan. @param {number} no @param {string} rule @param {string} state one of its states, "" when it has only one */
export function shapesOf(no, rule, state = "") {
  const file = `${no}-${rule}${state ? `-${state}` : ""}`;
  if (!kept.has(file)) kept.set(file, get(file).catch((e) => {
    kept.delete(file);
    throw e;
  }));
  return kept.get(file);
}

/** Units of the game in one line of the practice range. */
const LINE = 5;
/** A weapon's range on this plan. @param {{ line: number }} info @param {number | null | undefined} range in the game's units */
export const rangeOn = (info, range) => (range ? (range / LINE) * info.line : null);

const between = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
const far = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
/** The point at a share of a stretch of a path. @param {number[][]} path */
function along(path, share) {
  const l = path.slice(1).map((p, i) => far(path[i], p));
  let left = l.reduce((a, b) => a + b, 0) * share;
  for (let i = 0; i < l.length; i++) {
    if (left <= l[i]) return between(path[i], path[i + 1], l[i] ? left / l[i] : 0);
    left -= l[i];
  }
  return path[path.length - 1];
}
/**
 * Where the tower is when the counter of the side it goes for would show `left`: it waits at each checkpoint while the counter goes on.
 * @param {{ path: number[][][], stops: [number, number, number][] }} tower `stops`: the point of the path, what the counter shows on arriving and on leaving
 * @param {number} side 0 to the goal on the right, 1 to the one on the left @param {number} left 100 at the start, 0 at the goal
 */
export function towerAt(tower, side, left) {
  const path = tower.path[side];
  let i0 = 0, n0 = 100;
  for (const [i, come, go] of tower.stops) {
    if (left > come) return along(path.slice(i0, i + 1), (n0 - left) / (n0 - come));
    if (left >= go) return path[i];
    [i0, n0] = [i, go];
  }
  return along(path.slice(i0), Math.min(1, Math.max(0, (n0 - left) / n0)));
}

/** @typedef {[number, number, number, number] | [number, number, number, number, number]} Put when, whose place (0 to 7), and where; then 1 when it was read on the opened map, and not put by hand */
/** Seconds a player is still where they were last seen; and between two places read for the way from one to the other to be known. */
const STAYS = 4, APART = 3;
/**
 * Where one of the eight is at `t`, as far as somebody saw them in this life: on the way between two places when it is known, else where they were last,
 * as an old news; where they fell while they are down. Whoever nobody saw since their last return is nowhere (1.9.6). @param {{ len: number, down: [number, number][][] }} film @param {Put[]} puts @param {number} k @param {number} t
 * @param {[number, number]} base where their team starts
 * @returns {{ x: number, y: number, at: number, sure: boolean, down: boolean, read: boolean } | null} `at`: when they were seen there; `sure` is false when it is an old news; `read`: seen on the opened map; null when nobody knows
 */
export function whereAt(film, puts, k, t, base) {
  const falls = film.down[k], down = falls.find(([a, b]) => t >= a && t < b);
  if (down) {
    const at = whereAt({ ...film, down: film.down.map((l, i) => (i === k ? l.filter((x) => x !== down) : l)) }, puts.filter((p) => p[0] <= down[0]), k, down[0], base);
    // Read a while before the fall: they were somewhere else by then.
    return at && (at.sure || !at.read) ? { ...at, down: true } : null;
  }
  // This life: from the last return (or the start of the match) to the next fall.
  const from = falls.findLast(([, b]) => b <= t)?.[1] ?? 0, to = falls.find(([a]) => a > t)?.[0] ?? film.len;
  const own = puts.filter((p) => p[1] === k && p[0] >= from && p[0] <= to).sort((a, b) => a[0] - b[0]);
  if (!own.length) return null;
  // By hand, the whole life is told: it begins at the start.
  if (!own[0][4] && own[0][0] > from) own.unshift([from, k, ...base]);
  const i = own.findLastIndex((p) => p[0] <= t), a = own[i], b = own[i + 1];
  if (!a) return null;
  if (b && ((!a[4] && !b[4]) || b[0] - a[0] <= APART)) {
    const [x, y] = between([a[2], a[3]], [b[2], b[3]], b[0] > a[0] ? (t - a[0]) / (b[0] - a[0]) : 1);
    return { x, y, at: t, sure: true, down: false, read: !!a[4] };
  }
  return { x: a[2], y: a[3], at: a[0], sure: t - a[0] <= STAYS, down: false, read: !!a[4] };
}
/** One more place: it takes the one of the same moment. @param {Put[]} puts @param {Put} put @returns {Put[]} */
export const putAt = (puts, put, near = 0.6) => [...puts.filter((p) => p[1] !== put[1] || Math.abs(p[0] - put[0]) > near), put].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
