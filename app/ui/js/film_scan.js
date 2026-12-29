// Any match of any recording (1.9.5): which one of the player's history it is, told by the eight weapons on the strip; the others are read all the same,
// somebody else's match or a tournament. Everything happens in this page. film_sweep.js finds the matches.
import { api } from "./api.js";
import { abilities, closeVideo, eyeOn, linesBefore, lookFor, mapWatch, openVideo, partOf, pictures, ReadError, stripOf, tagsOf, watch } from "./film_reader.js";
import { gunOf, likeEach } from "./vision/icons.js";
import { RAIL } from "./vision/rail.js";
import { GAUGE } from "./vision/gauge.js";
import { FEED } from "./vision/feed.js";
import { CAUSE, Causes } from "./vision/cause.js";
import { filmOf, leftEarly, PIECE, sameClock, seenOf, Skips } from "./vision/pieces.js";
import { filmOfAny, ruleSeen, sameEight, WHOLE } from "./vision/watcher.js";
import { finish, Tracker } from "./vision/track.js";
import { Eyes } from "./vision/eyes.js";
import { left } from "./vision/facts.js";
import { JUDGES, Jury } from "./vision/judge.js";
import { readClock } from "./vision/hud.js";

let shelf = null;
/** Some pictures are still on their way: they are looked for again that long after, in milliseconds. */
const MISSING = 45_000;
/** @type {Promise<any> | null} */
let listed = null;
/** Every weapon of the game with its name and the address of its picture: the pages have them at once, long before the pictures are read (1.9.8). */
export const arms = () => (listed ??= api.get("/api/films/weapons").catch((e) => {
  listed = null;
  throw e;
}));
/** Every weapon whose picture is on this PC, once, with what its picture looks like. */
export const armoury = () => (shelf ??= arms().then(async ({ weapons, powers }) => {
  const art = await pictures(weapons);
  if (weapons.some((w) => !art.has(w.weaponId))) setTimeout(() => (shelf = listed = null), MISSING);
  return { weapons, powers, art, stuff: await abilities(powers ?? []) };
}).catch((e) => {
  shelf = null;
  throw e;
}));

/** How much each of the eight icons looks like each weapon. @param {any} raw what the tracker gives */
export function likes(raw, art) {
  return raw.art.map((a, k) => {
    const ink = raw.ink[k < 4 ? 0 : 1];
    if (!a || !ink) return null;
    return likeEach(a.px, ink, art);
  });
}
/** The weapon of each place, null where no icon was clear enough. */
export const weaponsOf = (like) => like.map(gunOf);
/** The same while the match goes on (1.9.7): one icon after the other, the page breathes in between. @param {any} raw @param {Map<string, Float32Array>} art @param {(string | null)[]} known @returns {Promise<(string | null)[]>} */
export async function gunsNow(raw, art, known) {
  const out = [...known];
  for (let k = 0; k < 8; k++) {
    const a = raw.art[k], ink = raw.ink[k < 4 ? 0 : 1];
    if (!a || !ink) continue;
    out[k] = gunOf(likeEach(a.px, ink, art)) ?? out[k];
    await new Promise((ok) => {
      const c = new MessageChannel();
      c.port1.onmessage = () => (c.port1.close(), ok(null));
      c.port2.postMessage(0);
    });
  }
  return out;
}

/**
 * Who won, as the judges show it a few seconds after the end (1.9.7): 0 for the places 0 to 3; null when the recording stops or shows something else before.
 * @param {any} v the open recording @param {any} rect @param {any} raw what the tracker gives @param {number} from when the match ended in the recording
 */
async function judgesAfter(v, rect, raw, from, check) {
  if (!raw.ink?.[0] || !raw.ink[1] || from > v.total - 2) return null;
  const jury = new Jury(raw.ink);
  let won = null;
  await watch(v, rect, from, Math.min(v.total - 0.1, from + JUDGES), (t) => {
    // The clock of the next match: nothing more to wait for.
    if (t > from + 4 && (readClock(stripOf(v, rect))?.sure ?? 0) > 0.9) return false;
    const said = jury.see(partOf(v, rect, WHOLE), t);
    won = said?.won ?? null;
    return !said;
  }, check);
  return won;
}

/**
 * Reads one of these matches from its start to its end, whoever plays it. Tells at last whether it is in the history: with the deaths of
 * each place and its length, matches played in a row by the same eight are told apart.
 * @param {string} src @param {{ zero: number, L: number, turf: boolean | null, from: number, to: number }} m where its clock shows 0:00, and how long it is @param {any} rect @param {{ onProgress?: (share: number) => void, signal?: AbortSignal, at?: number | null, after?: number }} o
 *   `after`: what comes before that second of the recording is another match's
 */
export async function readAny(src, m, rect, { onProgress, onFirst = null, signal, at = null, length = null, after = 0 } = {}) {
  const check = () => {
    if (signal?.aborted) throw new ReadError("stopped");
  };
  const v = await openVideo(src, length);
  try {
    // What the first pictures say: the weapons and the mode, long before the end (1.9.6).
    const early = [8, 20, 45, 90], tellEarly = (t) => {
      if (!onFirst || !early.length || t - from < early[0] || !tracker.cur?.rows.length) return;
      early.shift();
      const raw = finish(tracker.cur);
      onFirst({ weapons: weaponsOf(likes(raw, art)), rule: ruleSeen(raw) });
    };
    // Cut in the middle of the match (1.9.7), a recording goes on as if the missing part had been there: `t` is its second, `at` the one everything is written at.
    const skips = new Skips();
    const { art, stuff } = await armoury(), films = [], tracker = new Tracker({ onMatch: (f) => films.push(f) }), eyes = new Eyes(), causes = new Causes(), eye = eyeOn(v, rect), map = mapWatch(eye, tracker), from = Math.max(after, m.zero - m.L - 2), to = Math.min(v.total - 0.1, m.zero + 200);
    /** When its own clock was there, first and last. @type {[number, number] | null} */
    let end = from, ours = null;
    Object.assign(map.cards, await linesBefore(v, rect, m.zero - m.L, check, after));
    await watch(v, rect, from, to, (second) => {
      const strip = eye.strip(), mine = tracker.cur?.running && sameClock(tracker.cur.zero, m.zero) ? tracker.cur.zero : null, c = mine === null ? null : readClock(strip), t = skips.at(second, c && c.sure > 0.85 ? c.sec : null, mine, () => sameEight(tracker, strip));
      if (t === null) return true;
      const now = tracker.add(t, strip, eye.part(RAIL));
      eyes.add(t, eye.part(GAUGE), eye.part(FEED));
      if (lookFor(now)) causes.add(t, eye.part(CAUSE));
      eye.settle(tracker.cur);
      map.look(t, now);
      tellEarly(t);
      onProgress?.(Math.min(1, (t - from) / Math.max(30, m.to - from)));
      end = t;
      if (tracker.cur && sameClock(tracker.cur.zero, m.zero)) ours = [ours?.[0] ?? t, t];
      // In a recording made of pieces the one before may come first: only the match that was found ends the reading.
      return !filmOf(films, m.zero);
    }, check);
    const going = tracker.cur, next = going && !sameClock(going.zero, m.zero) ? going.rows[0]?.t ?? null : null;
    tracker.end();
    const raw = filmOf(films, m.zero);
    if (!raw) throw new ReadError(ours && ours[1] - ours[0] < PIECE ? "short" : "not_seen", ours ? skips.back(ours[1]) : null);
    const cut = leftEarly(raw, { end, next }), until = skips.back(raw.zero + raw.to);
    if (seenOf(raw) < PIECE) throw new ReadError("short", until);
    raw.eyes = eyes.between(raw.zero, raw.from, raw.to);
    raw.causes = causes.all().map((c) => ({ ...c, t: c.t - raw.zero }));
    raw.whole = !cut;
    const turf = raw.top <= 180 && (m.turf ?? raw.top > 170), like = likes(raw, art), made = filmOfAny(raw, { turf, guns: weaponsOf(like), art });
    if (!made) throw new ReadError("not_seen");
    const { film, len, who, L } = made, start = raw.zero - L, deaths = film.down.map((l) => l.length);
    // Left before its end, neither its length nor all its deaths are known.
    const told = await api.post("/api/films/recognise", { like, ...(cut || raw.from + L > 5 ? {} : { deaths }), ...(cut ? {} : { len }), turf, at: at === null ? null : at + start * 1000 }).catch(() => ({ found: [], sure: false }));
    // SplatNet says who won the matches of the history, and a counter at zero says it of the others.
    const won = told.sure || cut || [0, 1].some((s) => left(film, s, len) === 0) ? null : await judgesAfter(v, rect, raw, until, check);
    return { raw, like, film, start, len, cut, won, segs: skips.segs(start, len), first: raw.zero + raw.from, until, turf, kind: raw.kind, who, weapons: weaponsOf(like), ...(tagsOf({ words: eyes.words(raw.zero, raw.from, raw.to), cards: map.cards }, film, who, L) ?? { tags: null, also: null }), gear: map.cards.stuff(who, stuff), look: map.cards.mode, ...told };
  } finally {
    closeVideo(v);
  }
}

/** The names of a match read, by the places of its film: those of the history have the player's team on the left. @param {{ tags: any[] | null, also?: any[] | null }} r @param {boolean} swapped */
export function tagsFor(r, swapped) {
  const turn = (/** @type {any[] | null | undefined} */ l) => (l && swapped ? [...l.slice(4), ...l.slice(0, 4)] : l ?? null);
  return { tags: turn(r.tags), also: turn(r.also) };
}
