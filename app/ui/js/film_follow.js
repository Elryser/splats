// The second looks at the recordings (1.9.6): one at a time, whatever page is open, and never while a match is being read. Each gives the way of whoever films
// on the plan; and the stage first, for a match watched whose map nobody said.
import { seenPart } from "./vision/pieces.js";
import { api } from "./api.js";
import { readClock } from "./vision/hud.js";
import { followReading, onceRead, reading } from "./film_queue.js";
import { clockAround, closeVideo, lastRect, openVideo, ReadError, seek, stripOf } from "./film_reader.js";
import { findStage, readTrail } from "./film_trail.js";
import { stageIdOf, stageNo } from "./plans.js";

let waiting = [], now = null, part = 0, stopper = null, busy = false;
/** Where the recording of a match is, when only this page knows: a file that was not found again on the disk. */
const own = new Map(), watchers = new Set(), failed = new Set();
const state = (saved = null) => ({ now, part, waiting: [...waiting], failed, saved });
const tell = (saved = null) => watchers.forEach((fn) => fn(state(saved)));
export const following = () => state();
/** @returns {() => void} stop listening */
export function onFollow(fn) {
  watchers.add(fn);
  return () => watchers.delete(fn);
}

/**
 * The recordings of a match that show it through somebody's eyes, and whose way is not known yet, or was read before the opened map set it right (1.9.8).
 * @param {any} d what /api/film/<match> gives @param {{ src: string, start: number, segs?: [number, number, number][], who: number } | null} [mine] the file only this page has
 */
export function takesOf(d, mine = null) {
  if (!d?.film) return [];
  const all = [], add = (who, src, segs, length = null) => {
    if (d.film.who.includes(who) && !(`s${who}` in (d.trails ?? {})) && !all.some((x) => x.who === who)) all.push({ who, src, segs, length });
  }, self = d.players.find((p) => p.isSelf)?.ord, v = d.video, [a, b] = seenPart(d.film), seen = (start) => [[start + a, start + b, a]];
  if (mine) add(mine.who, mine.src, mine.segs?.length > 1 ? mine.segs : seen(mine.start));
  if (v?.plays && v.found && self !== undefined && (d.own !== false || v.eyes)) add(self, `/api/videos/${v.id}`, v.segs ?? seen(v.at));
  for (const x of d.views ?? []) if (typeof x.who === "number" && !x.clip) add(x.who, `/api/videos/${x.id}`, x.segs);
  return all;
}
/** Whether something is left to look at in a match. */
export const canFollow = (d) => takesOf(d, own.get(d?.key)).length > 0;

async function stageOf(d, mine, check) {
  // The view from above is before the start and behind the result: those of this match, when its recording has them.
  const [a, b] = d.film ? seenPart(d.film) : [0, d.duration], cut = mine?.cut ?? d.video?.cut ?? false, ends = !cut && b > d.duration - 3;
  const src = mine?.src ?? (d.video?.plays ? `/api/videos/${d.video.id}` : null), start = mine?.start ?? d.video?.at;
  if (!src || start === undefined || (a > 3 && !ends)) return null;
  const v = await openVideo(src);
  try {
    let rect = lastRect();
    const in3 = start + a + (b - a) * 0.3;
    await seek(v, in3);
    if (!rect || (readClock(stripOf(v, rect))?.sure ?? 0) < 0.8) rect = (await clockAround(v, in3, check))?.rect ?? rect;
    return rect ? await findStage(v, rect, a > 3 ? null : start, ends ? start + d.duration : null, d.rule, check, (x) => (part = x * 0.1)) : null;
  } finally {
    closeVideo(v);
  }
}

async function one(key) {
  const path = `/api/film/${encodeURIComponent(key)}`, mine = own.get(key) ?? null, check = () => {
    if (stopper.signal.aborted) throw new ReadError("stopped");
  };
  let d = await api.get(path);
  if (d.own === false && !stageNo(d.stageId)) {
    const no = await stageOf(d, mine, check);
    if (no) {
      await api.post(`/api/watched/${key}`, { stage: stageIdOf(no) });
      tell(d = await api.get(path));
    }
  }
  const no = stageNo(d.stageId), takes = no ? takesOf(d, mine) : [];
  for (const [i, x] of takes.entries()) {
    const { trail, seen } = await readTrail(x.src, { segs: x.segs, film: d.film, place: d.film.who.indexOf(x.who), stage: no, rule: d.rule, length: x.length }, { signal: stopper.signal, onProgress: (p) => {
      part = (i + p) / takes.length;
      tell();
    } });
    await api.post(`${path}/trail`, { who: x.who, trail, seen });
    tell(d = await api.get(path));
  }
}

async function work() {
  busy = true;
  while (waiting.length) {
    // The matches being read come first.
    if (reading().now) {
      await new Promise((ok) => {
        const leave = followReading((s) => {
          if (s.now || s.waiting.length) return;
          leave();
          ok();
        });
      });
    }
    now = waiting.shift();
    if (!now) break;
    part = 0;
    stopper = new AbortController();
    tell();
    try {
      await one(now);
      failed.delete(now);
    } catch (e) {
      if (e?.code !== "stopped") failed.add(now);
    }
    now = null;
    tell();
  }
  busy = false;
  stopper = null;
}
/** @param {string} key the match @param {{ src: string, start: number, who: number } | null} [mine] its recording, when only this page has it */
export function followMatch(key, mine = null) {
  if (mine) own.set(key, mine);
  if (key === now || waiting.includes(key)) return;
  waiting.push(key);
  failed.delete(key);
  if (!busy) work();
  else tell();
}
export function stopFollowing() {
  waiting = [];
  stopper?.abort();
}
// A match that was just read is followed at once.
onceRead((d) => canFollow(d) && followMatch(d.key));
