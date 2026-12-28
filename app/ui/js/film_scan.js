// Any recording (1.9.5): the matches it holds, found by the game's clock; which ones are in the player's history, told by the eight
// weapons on the strip; and the others read all the same, somebody else's match or a tournament. Everything happens in this page.
import { api } from "./api.js";
import { clockAround, closeVideo, keepRect, lastRect, lookFor, openVideo, partOf, pictures, ReadError, seek, stripOf, watch } from "./film_reader.js";
import { likeness } from "./vision/icons.js";
import { readClock } from "./vision/hud.js";
import { RAIL } from "./vision/rail.js";
import { GAUGE } from "./vision/gauge.js";
import { FEED } from "./vision/feed.js";
import { blame, CAUSE, Causes } from "./vision/cause.js";
import { Tracker } from "./vision/track.js";
import { Eyes, victims, whoseEyes } from "./vision/eyes.js";
import { settle } from "./vision/settle.js";

/** Seconds between two looks, and how many of them at most in a long recording. */
const LOOK = 6, LOOKS = 1400;
/** Under this, an icon is nobody's weapon. */
const SEEN = 0.5;

let shelf = null;
/** Every weapon whose picture is on this PC, once. */
export const armoury = () => (shelf ??= api.get("/api/films/weapons").then(async ({ weapons }) => ({ weapons, art: await pictures(weapons) })).catch((e) => {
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
const best = (l) => (l ? Object.entries(l).reduce((a, b) => (b[1] > a[1] ? b : a), ["", 0]) : ["", 0]);
/** The weapon of each place, null where no icon was clear enough. */
export const weaponsOf = (like) => like.map((l) => {
  const [id, v] = best(l);
  return v >= SEEN ? id : null;
});

/**
 * @param {string} src @param {{ onProgress?: (share: number) => void, onFound?: (m: any) => void, signal?: AbortSignal, at?: number | null }} o `at`: when the
 * recording starts, when its name tells
 * @returns {Promise<{ rect: any, matches: any[] }>} each with `zero` (when the clock shows 0:00), `from`, `to`, `len`, `like`, `kind`, and what the history says
 */
export async function scanVideo(src, { onProgress, onFound, signal, at = null, length = null } = {}) {
  const check = () => {
    if (signal?.aborted) throw new ReadError("stopped");
  };
  const v = await openVideo(src, length), D = v.total;
  try {
    const { art } = await armoury();
    onProgress?.(0);
    // Where the game is in the picture: the same place all along.
    let rect = null;
    const tries = Math.min(16, Math.max(4, Math.ceil(D / 90)));
    for (let i = 0; i < tries && !rect; i++) rect = (await clockAround(v, D * ((i * 0.618 + 0.5) % 1), check))?.rect ?? null;
    rect ??= lastRect();
    if (!rect) throw new ReadError("no_match");
    keepRect(rect);
    const groups = [], step = Math.max(LOOK, D / LOOKS), out = [];
    const finish = async (g) => {
      g.over = true;
      const raw = g.n >= 4 ? g.tracker.end() : null;
      if (!raw) return;
      const like = likes(raw, art), turf = g.top > 180 ? false : g.top >= 180 - step - 6 && g.top <= 180 && g.alone ? true : null, L = turf ? 180 : 300;
      const m = { zero: raw.zero, L, turf, from: Math.max(0, raw.zero - L), to: Math.min(D, raw.zero + Math.max(raw.to, 0)), like, kind: raw.kind, weapons: weaponsOf(like), sure: false, found: [] };
      Object.assign(m, await api.post("/api/films/recognise", { like, turf, at: at === null ? null : at + m.from * 1000 }).catch(() => ({})));
      out.push(m);
      onFound?.(m);
    };
    let blank = true;
    for (let t = Math.min(1, D / 2); t < D; t += step) {
      check();
      await seek(v, t);
      const px = stripOf(v, rect), c = readClock(px), now = v.currentTime;
      onProgress?.(t / D);
      if (c && c.sure > 0.85) {
        const zero = now + c.sec + 0.5;
        // The clock stands still for a few seconds before the start: the same match, its zero a little later.
        let g = groups.find((x) => !x.over && (Math.abs(x.zero - zero) < 1.6 || (c.sec === x.top && zero > x.zero && zero - x.zero < step * 1.6)));
        if (!g) groups.push(g = { zero, top: c.sec, n: 0, last: now, alone: blank, tracker: new Tracker({ lost: 1e9, least: 4 }) });
        if (c.sec === g.top) g.zero = zero;
        g.n++;
        g.last = now;
        g.tracker.add(now, px, partOf(v, rect, RAIL));
      }
      blank = !c;
      for (const g of groups) if (!g.over && now > g.zero + 45 && now - g.last > step * 2.5) await finish(g);
    }
    for (const g of groups) if (!g.over) await finish(g);
    return { rect, matches: out.sort((a, b) => a.zero - b.zero) };
  } finally {
    closeVideo(v);
  }
}

/**
 * Reads one of these matches from its start to its end, whoever plays it. Tells at last whether it is in the history: with the deaths of
 * each place and its length, matches played in a row by the same eight are told apart.
 * @param {string} src @param {any} m one of scanVideo's @param {any} rect @param {{ onProgress?: (share: number) => void, signal?: AbortSignal, at?: number | null }} o
 */
export async function readAny(src, m, rect, { onProgress, signal, at = null, length = null } = {}) {
  const check = () => {
    if (signal?.aborted) throw new ReadError("stopped");
  };
  const v = await openVideo(src, length);
  try {
    const { art } = await armoury(), films = [], tracker = new Tracker({ onMatch: (f) => films.push(f) }), eyes = new Eyes(), causes = new Causes(), from = Math.max(0, m.zero - m.L - 2), to = Math.min(v.total - 0.1, m.zero + 200);
    await watch(v, rect, from, to, (t) => {
      const now = tracker.add(t, stripOf(v, rect), partOf(v, rect, RAIL));
      eyes.add(t, partOf(v, rect, GAUGE), partOf(v, rect, FEED));
      if (lookFor(now)) causes.add(t, partOf(v, rect, CAUSE));
      onProgress?.(Math.min(1, (t - from) / Math.max(30, m.to - from)));
      return !films.length;
    }, check);
    tracker.end();
    const raw = films.sort((a, b) => b.to - b.from - (a.to - a.from))[0];
    if (!raw) throw new ReadError("not_seen");
    const turf = raw.top <= 180 && (m.turf ?? raw.top > 170), L = turf ? 180 : 300, len = Math.round(Math.max(20, raw.to + L) * 10) / 10, like = likes(raw, art);
    raw.eyes = eyes.between(raw.zero, raw.from, raw.to);
    const players = Array.from({ length: 8 }, (_, ord) => ({ ord, team: ord < 4 ? "us" : "them", deaths: null }));
    const film = settle(raw, { rule: turf ? "turf" : "zones", duration: len, players });
    if (!film) throw new ReadError("not_seen");
    film.check = { ...film.check, seen: 0, of: 0, off: 0 };
    delete film.check.kills;
    const guns = weaponsOf(like), by = blame(causes.all().map((c) => ({ ...c, t: c.t - raw.zero + L })), film, (k) => art.get(guns[k]));
    if (by.length) film.by = by;
    const T = ([a, b]) => [Math.max(0, a + L), b + L], who = whoseEyes({ ready: film.ready, down: film.down }, { gauge: film.eyes?.gauge ?? [], ready: (raw.eyes?.ready ?? []).map(T) }, [[0, len]]);
    // Whose eyes it was could not be told before now: the splats go to the other side of whoever is followed.
    if (film.eyes && who !== null) film.eyes.kills = victims((raw.eyes?.kills ?? []).map((t) => t + L), film.down, who < 4 ? 0 : 1);
    const start = raw.zero - L, deaths = film.down.map((l) => l.length);
    const told = await api.post("/api/films/recognise", { like, deaths, len, turf, at: at === null ? null : at + start * 1000 }).catch(() => ({ found: [], sure: false }));
    return { raw, like, film, start, len, turf, kind: raw.kind, who, weapons: weaponsOf(like), ...told };
  } finally {
    closeVideo(v);
  }
}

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
