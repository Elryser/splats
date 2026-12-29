// Any match of any recording (1.9.5): which one of the player's history it is, told by the eight weapons on the strip; the others are read all the same,
// somebody else's match or a tournament. Everything happens in this page. film_sweep.js finds the matches.
import { api } from "./api.js";
import { abilities, closeVideo, lookFor, mapWatch, openVideo, partOf, pictures, ReadError, stripOf, tagsOf, watch } from "./film_reader.js";
import { gunOf, likeEach, likeness } from "./vision/icons.js";
import { RAIL } from "./vision/rail.js";
import { GAUGE } from "./vision/gauge.js";
import { FEED } from "./vision/feed.js";
import { CAUSE, Causes } from "./vision/cause.js";
import { filmOf, leftEarly, PIECE, sameClock, seenOf } from "./vision/pieces.js";
import { filmOfAny, ruleSeen } from "./vision/watcher.js";
import { finish, Tracker } from "./vision/track.js";
import { Eyes, victims, whoseEyes } from "./vision/eyes.js";
import { settle } from "./vision/settle.js";

let shelf = null;
/** Every weapon whose picture is on this PC, once. */
export const armoury = () => (shelf ??= api.get("/api/films/weapons").then(async ({ weapons, powers }) => ({ weapons, powers, art: await pictures(weapons), stuff: await abilities(powers ?? []) })).catch((e) => {
  shelf = null;
  throw e;
}));

/** How much each of the eight icons looks like each weapon. @param {any} raw what the tracker gives */
export function likes(raw, art) {
  return raw.art.map((a, k) => {
    const ink = raw.ink[k < 4 ? 0 : 1];
    if (!a || !ink) return null;
    return Object.fromEntries([...art].map(([id, pic]) => [id, Math.round(likeness(a.px, ink, pic) * 1000) / 1000]));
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
    const { art, stuff } = await armoury(), films = [], tracker = new Tracker({ onMatch: (f) => films.push(f) }), eyes = new Eyes(), causes = new Causes(), map = mapWatch(v, rect, tracker), from = Math.max(after, m.zero - m.L - 2), to = Math.min(v.total - 0.1, m.zero + 200);
    /** When its own clock was there, first and last. @type {[number, number] | null} */
    let end = from, ours = null;
    await watch(v, rect, from, to, (t) => {
      const now = tracker.add(t, stripOf(v, rect), partOf(v, rect, RAIL));
      eyes.add(t, partOf(v, rect, GAUGE), partOf(v, rect, FEED));
      if (lookFor(now)) causes.add(t, partOf(v, rect, CAUSE));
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
    if (!raw) throw new ReadError(ours && ours[1] - ours[0] < PIECE ? "short" : "not_seen", ours?.[1] ?? null);
    const cut = leftEarly(raw, { end, next }), until = raw.zero + raw.to;
    if (seenOf(raw) < PIECE) throw new ReadError("short", until);
    raw.eyes = eyes.between(raw.zero, raw.from, raw.to);
    raw.causes = causes.all().map((c) => ({ ...c, t: c.t - raw.zero }));
    const turf = raw.top <= 180 && (m.turf ?? raw.top > 170), like = likes(raw, art), made = filmOfAny(raw, { turf, guns: weaponsOf(like), art });
    if (!made) throw new ReadError("not_seen");
    const { film, len, who, L } = made, start = raw.zero - L, deaths = film.down.map((l) => l.length);
    // Left before its end, neither its length nor all its deaths are known.
    const told = await api.post("/api/films/recognise", { like, ...(cut || raw.from + L > 5 ? {} : { deaths }), ...(cut ? {} : { len }), turf, at: at === null ? null : at + start * 1000 }).catch(() => ({ found: [], sure: false }));
    return { raw, like, film, start, len, cut, first: raw.zero + raw.from, until, turf, kind: raw.kind, who, weapons: weaponsOf(like), tags: tagsOf({ words: eyes.words(raw.zero, raw.from, raw.to), cards: map.cards }, film, who, L), gear: map.cards.stuff(who, stuff), ...told };
  } finally {
    closeVideo(v);
  }
}

/** The names of a match read, by the places of its film: those of the history have the player's team on the left. @param {{ tags: any[] | null, sure?: boolean }} r @param {boolean} swapped */
export const tagsFor = (r, swapped) => (r.tags && swapped ? [...r.tags.slice(4), ...r.tags.slice(0, 4)] : r.tags);

/**
 * What was read, as a match of the history: its film when it had none, and this recording as one more view of it.
 * @param {Awaited<ReturnType<typeof readAny>>} r @param {any} d what /api/film/<match> gives @param {string} id the recording's
 */
export function asKnown(r, d, id) {
  const film = d.film ?? settle({ ...r.raw, eyes: null }, d, (k, p) => r.like[k]?.[p.weaponId] ?? null, true);
  if (!film) return null;
  const e = r.raw.eyes, L = r.turf ? 180 : 300, T = (t) => Math.max(0, t + L), ready = (e?.ready ?? []).map((x) => x.map(T)), gauge = (e?.gauge ?? []).map(([t, v]) => [T(t), v]);
  const place = whoseEyes(film, { ready, gauge }, [[0, d.duration]]), side = place === null || place < 4 ? 0 : 1;
  return { film: d.film ? null : film, view: { id, who: place === null ? null : film.who[place], segs: [[Math.max(0, r.start), r.start + r.len, Math.max(0, -r.start)]], eyes: { gauge, kills: victims((e?.kills ?? []).map(T), film.down, side) } } };
}
