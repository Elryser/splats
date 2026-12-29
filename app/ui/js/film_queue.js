// The matches being read in the recordings (1.9.5): one at a time, and whatever page is open. The reading goes on while the player
// looks at something else, and every page shows the same progress.
import { api } from "./api.js";
import { ReadError, readMatch } from "./film_reader.js";

let waiting = [], now = null, part = 0, step = "search", stopper = null, done = 0, of = 0;
const failed = new Map(), watchers = new Set(), after = new Set();
const state = (saved = null) => ({ now, part, step, done, of, failed, saved, waiting: [...waiting] });
const tell = (saved = null) => watchers.forEach((fn) => fn(state(saved)));

export const reading = () => state();
/** What is done with each match once it was read. @param {(saved: any) => void} fn */
export const onceRead = (fn) => void after.add(fn);
/** @returns {() => void} stop following */
export function followReading(fn) {
  watchers.add(fn);
  return () => watchers.delete(fn);
}

async function work() {
  while (waiting.length) {
    now = waiting.shift();
    part = 0;
    step = "search";
    stopper = new AbortController();
    tell();
    let saved = null;
    try {
      const d = await api.get(`/api/film/${encodeURIComponent(now)}`);
      if (!d.video?.plays) throw new ReadError("cant_play");
      const r = await readMatch(d, { signal: stopper.signal, onProgress: (p) => {
        const near = Math.round(p.part * 100) === Math.round(part * 100) && p.step === step;
        part = p.part;
        step = p.step;
        if (!near) tell();
      } });
      saved = await api.post(`/api/film/${encodeURIComponent(now)}`, { film: r.film, video: { id: d.video.id, shift: r.shift, length: r.length } });
      // SplatNet says who they are: the way the game writes their names is learned, for the videos of others.
      if (r.tags || r.look) await api.post("/api/films/names", { key: now, tags: r.tags, also: r.also, look: r.look }).catch(() => {});
      failed.delete(now);
      after.forEach((fn) => fn(saved));
    } catch (e) {
      if (e?.code !== "stopped") failed.set(now, e instanceof ReadError ? e.code : String(e?.message ?? e));
    }
    done++;
    now = null;
    tell(saved);
  }
  stopper = null;
  tell();
}

/** @param {string[]} keys the matches, in the order wanted */
export function readFilms(keys) {
  const more = keys.filter((k) => k !== now && !waiting.includes(k)), idle = !now && !waiting.length;
  if (idle) done = of = 0;
  for (const k of more) failed.delete(k);
  waiting.push(...more);
  of += more.length;
  if (idle && more.length) work();
  else tell();
}
export function stopReading() {
  of -= waiting.length;
  waiting = [];
  stopper?.abort();
}

const WORDS = { cant_play: "film.e.cantPlay", no_match: "film.e.noMatch", not_seen: "film.e.notSeen", writing: "film.e.writing" };
/** What went wrong, in the player's words. */
export const failure = (t, code) => t(WORDS[code] ?? "common.error", { msg: code });
