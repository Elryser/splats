// A whole recording, read from its start (1.9.6): the first match is looked for where the video begins and read at once, while the video plays; it is kept,
// then comes the next one, to the end. Nothing to look for first, nothing to click match after match.
import { api } from "./api.js";
import { clockAround, closeVideo, keepRect, lastRect, openVideo, ReadError, seek, stripOf } from "./film_reader.js";
import { asKnown, readAny, tagsFor } from "./film_scan.js";
import { followMatch } from "./film_follow.js";
import { findStage } from "./film_trail.js";
import { stageIdOf } from "./plans.js";
import { readClock } from "./vision/hud.js";
import { holds } from "./vision/teams.js";

/** Seconds between two looks for a match, and between the two that tell whether its clock runs. */
const LOOK = 5, AGAIN = 1.7, CLEAR = 0.85;

/** Where the next match's clock shows 0:00, from a moment of the recording on; null when there is none left. */
async function nextMatch(v, rect, from, check, tell) {
  let held = 0;
  for (let t = from; t < v.total - 6; t += held ? AGAIN : LOOK) {
    check();
    await seek(v, t);
    tell(t);
    const a = readClock(stripOf(v, rect)), at = v.currentTime;
    if (!a || a.sure < CLEAR) {
      held = 0;
      continue;
    }
    await seek(v, at + AGAIN);
    const b = readClock(stripOf(v, rect)), zero = at + a.sec + 0.5;
    if (!b || b.sure < CLEAR) continue;
    // The clock waits before the start: it begins any moment now.
    if (b.sec === a.sec && held++ < 14) continue;
    if (Math.abs(v.currentTime + b.sec + 0.5 - zero) < 1.3) return { zero, sec: a.sec };
    held = 0;
  }
  return null;
}
/** Three minutes or five: what the clock showed before, when the recording has it. */
async function lengthAt(v, rect, { zero, sec }, check) {
  if (sec > 181) return 300;
  for (const d of [186, 196, 210]) {
    if (zero - d < 0.5) return null;
    check();
    await seek(v, zero - d);
    const c = readClock(stripOf(v, rect));
    if (c && c.sure > 0.7 && Math.abs(v.currentTime + c.sec + 0.5 - zero) < 2) return 300;
  }
  return 180;
}

/**
 * @typedef {{ n: number, from: number, state: "reading" | "keeping" | "ask" | "whose" | "kept" | "failed", share: number, stage?: number | null, weapons?: (string | null)[], rule?: string | null, r?: any, key?: string, own?: boolean, code?: string, d?: any, view?: any }} Found one match of the recording: `from`, where it begins in it
 */
/**
 * @param {string} src @param {{ file: { id: string | null, name: string, at?: string | null, len?: number | null }, of?: () => string, signal: AbortSignal, onState: (s: { step: "search" | "read" | "done", t: number, total: number, list: Found[] }) => void }} o
 * `of`: whose video it is, when somebody said it
 */
export async function sweep(src, { file, of = () => "", signal, onState }) {
  const check = () => {
    if (signal.aborted) throw new ReadError("stopped");
  };
  const v = await openVideo(src, file.len ?? null), D = v.total, list = [], at = Date.parse(file.at ?? "") || null, state = { step: "search", t: 0, total: D, list }, tell = (over = {}) => onState(Object.assign(state, over));
  let usual = null;
  try {
    tell();
    let rect = null;
    for (const d of [0, 8, 20, 36, 60, 90, 130, 180, 260, 360, 500, 700, 1000, 1500, 2200]) {
      if (d > D - 6) break;
      const r = await clockAround(v, d, check);
      tell({ t: d });
      if (r) {
        rect = r.rect;
        break;
      }
    }
    rect ??= lastRect();
    if (!rect) throw new ReadError("no_match");
    keepRect(rect);
    for (let from = 0; from < D - 6;) {
      const m = await nextMatch(v, rect, from, check, (t) => tell({ step: "search", t }));
      if (!m) break;
      const long = await lengthAt(v, rect, m, check), L = long ?? 300, one = { n: list.length + 1, from: Math.max(0, m.zero - L), state: "reading", share: 0 };
      list.push(one);
      tell({ step: "read", t: one.from });
      try {
        // The stage first: the game shows all of it from above while the clock waits.
        one.stage = await findStage(v, rect, one.from, null, null, check).catch((e) => {
          if (e?.code === "stopped") throw e;
          return null;
        });
        if (one.stage) tell();
        one.r = await readAny(src, { zero: m.zero, L, turf: long === null ? null : long === 180, from: one.from, to: Math.min(D, m.zero) }, rect, { signal, at, length: file.len ?? null, onFirst: (x) => {
          Object.assign(one, { weapons: x.weapons, rule: x.rule });
          tell();
        }, onProgress: (share) => {
          one.share = share;
          tell({ t: one.from + share * L });
        } });
        one.from = Math.max(0, one.r.start);
        one.state = "keeping";
        tell();
        // The four guns of the player followed so far say which side is theirs in the next match.
        const place = one.r.who ?? holds(one.r.weapons, usual);
        if (one.r.who !== null) usual = one.r.weapons[one.r.who];
        await keep(src, one, file, { name: of().trim(), place });
        from = one.r.start + one.r.len + 6;
      } catch (e) {
        if (e?.code === "stopped") throw e;
        Object.assign(one, { state: "failed", code: e?.code ?? String(e?.message ?? e) });
        from = m.zero + 25;
      }
      tell();
    }
    tell({ step: "done", t: D });
  } finally {
    closeVideo(v);
  }
}

/**
 * Keeps a match that was read: with the one of the history it is, or on its own. `chosen`: the match somebody pointed at among several, "" for none of them.
 * @param {string} src @param {Found} one @param {{ id: string | null, name: string }} file @param {{ name?: string, place?: number | null, chosen?: string | null }} o
 */
export async function keep(src, one, file, { name = "", place = null, chosen = null } = {}) {
  const r = one.r, key = chosen ?? (r.sure ? r.found[0].key : null), only = (who) => (file.id || who === null || who === undefined ? null : { src, start: r.start, who });
  // Played in a row by the same eight, and still not told apart: the player says which one it is.
  if (!key && chosen === null && r.found.length && r.found[0].score > 0.72) return void (one.state = "ask");
  if (key) {
    const path = `/api/film/${encodeURIComponent(key)}`, d = await api.get(path), k = asKnown(r, d, file.id ?? "");
    if (k?.film) await api.post(path, { film: k.film });
    const met = r.found.find((x) => x.key === key);
    if (r.tags && k && met) await api.post("/api/films/names", { key, tags: tagsFor(r, met.swapped) }).catch(() => {});
    Object.assign(one, { key, own: true, d, view: k?.view ?? null, state: "kept" });
    // The player's own recording, found by its time: nothing to add. A file the disk does not have cannot be shown again.
    if (k && file.id && d.video?.id !== file.id) {
      if (k.view.who === null) return void (one.state = "whose");
      await placeView(one, k.view.who);
    }
    return followMatch(key, only(k?.view.who));
  }
  const made = await api.post("/api/watched", {
    title: file.name.replace(/\.[^.]+$/, ""), duration: r.len, turf: r.turf, kind: r.kind, weapons: r.weapons, who: place ?? 0, tags: r.tags, gear: r.gear, film: r.film, stage: one.stage ? stageIdOf(one.stage) : null, video: file.id ? { id: file.id, start: r.start, eyes: r.who !== null } : null,
    ...(name && place !== null ? { names: Array.from({ length: 8 }, (_, k) => (k === place ? name : "")) } : {}),
  });
  Object.assign(one, { key: made.key, own: false, state: "kept" });
  followMatch(made.key, only(r.who ?? 0));
}
/** Whose eyes this recording shows, for a match of the history. @param {Found} one @param {number | "top"} who */
export async function placeView(one, who) {
  await api.post(`/api/film/${encodeURIComponent(one.key)}/views`, { views: [{ ...one.view, who }, ...(one.d.views ?? []).filter((x) => x.who !== who)] });
  one.state = "kept";
  followMatch(one.key);
}
