// Reading a match in one of the player's recordings (1.9.5). The video plays fast and unseen in this page; a few times per second of
// the match, the strip at the top of the picture is read. Nothing leaves the PC and no picture is kept. The recording is found by
// its times, then the game's own clock says exactly where the match begins in it.
import { NAME } from "./vision/stage_name.js";
import { prepare, likeness } from "./vision/icons.js";
import { locate } from "./vision/locate.js";
import { readClock, readHud, STRIP } from "./vision/hud.js";
import { Light } from "./vision/light.js";
import { fitted } from "./vision/under.js";
import { Tracker } from "./vision/track.js";
import { Eyes, victims, whoseEyes } from "./vision/eyes.js";
import { placeMatch, stretches } from "./vision/place.js";
import { GAUGE } from "./vision/gauge.js";
import { FEED } from "./vision/feed.js";
import { RAIL } from "./vision/rail.js";
import { blame, CAUSE, Causes, moreBlame } from "./vision/cause.js";
import { lengthOf, settle, trusted } from "./vision/settle.js";
import { Cards, mapOpen, namesOf, recall, remember } from "./vision/names.js";
import { crossedOn } from "./vision/crossed.js";
import { Speed } from "./vision/speed.js";
import { WHOLE } from "./vision/watcher.js";
import { readyAbility } from "./vision/stuff.js";
import { Banners, COLUMNS } from "./vision/banners.js";
import { MODE, modeLook } from "./vision/mode_name.js";

/** Pictures wanted per second of match, and how fast the video goes for it. */
const EVERY = 0.24;
const SMALL = { w: 640, h: 360 };
const RECT_KEY = "splats.gameRect", WORDS_KEY = "splats.barWords";

export class ReadError extends Error {
  /** @param {"cant_play" | "no_match" | "not_seen" | "stopped" | "writing" | "short"} code @param {number | null} [until] where the match it is about stops, in the recording */
  constructor(code, until = null) {
    super(code);
    this.code = code;
    this.until = until;
  }
}

const canvas = (w, h) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c.getContext("2d", { willReadFrequently: true });
};
const once = (el, type, ms) => new Promise((ok) => {
  const done = (v) => {
    clearTimeout(timer);
    el.removeEventListener(type, yes);
    ok(v);
  }, yes = () => done(true), timer = setTimeout(() => done(false), ms);
  el.addEventListener(type, yes);
});
const rest = () => new Promise((r) => setTimeout(r));

/** How long a recording may take to open, in milliseconds: a PC that is busy is slow to answer, and says nothing about the file (1.9.7). */
const OPENS = 45_000;
/**
 * @param {string} src @param {number | null} [len] how long it is, for a file OBS is still writing: nothing in it says so yet @param {boolean} [again] opened a second time before it is said not to play
 * @returns the video, its length in `total`
 */
export async function openVideo(src, len = null, again = true) {
  const v = document.createElement("video");
  Object.assign(v, { muted: true, preload: "auto", playsInline: true, src });
  const ok = await Promise.race([once(v, "loadedmetadata", OPENS), once(v, "error", OPENS).then((e) => !e)]);
  if (!ok || !v.videoWidth) {
    closeVideo(v);
    if (again) return openVideo(src, len, false);
    throw new ReadError("cant_play");
  }
  v.total = Number.isFinite(v.duration) ? v.duration : len;
  if (!v.total) throw new ReadError("writing");
  return v;
}
export function closeVideo(v) {
  v.pause();
  v.removeAttribute("src");
  v.load();
}

const boards = new Map([STRIP, GAUGE, FEED, RAIL, CAUSE, WHOLE, NAME, MODE, ...COLUMNS].map((a) => [a, canvas(a.w, a.h)]));
/** A part of what the video shows (the strip, the gauge, the bars), for a game placed at `rect` in it. */
export function partOf(v, rect, a) {
  const W = v.videoWidth, H = v.videoHeight, k = (rect.w * W) / 1280, kv = (rect.w * H) / 720, g = boards.get(a);
  g.drawImage(v, rect.x * W + a.x * k, rect.y * H + a.y * kv, a.w * k, a.h * kv, 0, 0, a.w, a.h);
  return g.getImageData(0, 0, a.w, a.h).data;
}
export const stripOf = (v, rect) => partOf(v, rect, STRIP);
/** The parts of what the video shows as a clear one would show them (1.9.8): a recording may be paler or darker than the game. */
export function eyeOn(v, rect) {
  const light = new Light();
  return {
    strip() {
      const px = stripOf(v, rect), c = readClock(px);
      if (c && c.sure > 0.85) light.see(px, c.sec);
      return light.fix(px);
    },
    part: (a) => light[a === WHOLE ? "clear" : "fix"](partOf(v, rect, a)),
    /** The line under the clock tells the game's place better than the search did. @param {any} m the match being followed */
    settle(m) {
      const better = m?.fit && fitted(rect, m.fit);
      if (m?.fit) m.fit = null;
      if (better) rect = better, m.under = null;
    },
  };
}
/** Looks at the whole picture while the strip is away: the opened map says who is who (1.9.6). `look(t, now)`: after each picture, `now` what the tracker made of it. @param {{ part: (a: any) => any }} eye @param {any} tracker */
export function mapWatch(eye, tracker) {
  const cards = new Cards();
  let last = -9, of = null;
  return { cards, look(t, now) {
    if (now) return cards.back(of === tracker.cur);
    if (!tracker.cur?.running || t - last < 0.35) return;
    last = t;
    of = tracker.cur;
    const px = eye.part(WHOLE), c = cards.add(px, of.inks) || mapOpen(px) ? crossedOn(px, of.inks) : null;
    // The cards say who is down while the strip is hidden (1.9.8).
    if (c && t > of.last) (of.mapped ??= []).push({ t, ...c });
  } };
}
/** When the eight banners are there, in seconds before the clock starts to run: from sixteen to twelve, in every match. */
const BEFORE = [14.6, 13.8, 13, 12.4, 15.4];
/** Who plays, as the banners before the match say, and how the name of its mode is written (1.9.8). @param {any} v the open recording @param {any} rect @param {number} start when the clock starts to run @param {() => void} check @param {number} [after] what comes
 * before that second is another match's */
export async function linesBefore(v, rect, start, check, after = 0) {
  const b = new Banners();
  let mode = null;
  for (const d of BEFORE) {
    if (start - d < after || start - d > v.total) continue;
    check();
    await seek(v, start - d);
    // The name of the mode is whole from the second look on.
    if (b.add(COLUMNS.map((a) => partOf(v, rect, a))) && b.n > 1) mode = modeLook(partOf(v, rect, MODE)) ?? mode;
  }
  return { lineup: b.names(), mode };
}
/** The names of a match by place, with what earlier matches said of the words around them; `also`: the same ones in the other letters the game has (1.9.8).
 * @param {any} raw @param {any} film @param {number | null} who whose eyes it was, by place @param {number} L @returns {{ tags: any[], also: any[] } | null} */
export function tagsOf(raw, film, who, L) {
  let seen = null;
  try {
    seen = JSON.parse(localStorage.getItem(WORDS_KEY));
  } catch { /* told by this match alone */ }
  const { tags, also, own, kills } = namesOf(raw, { kills: film.eyes?.kills ?? [], who, L, down: film.down }, recall(seen));
  try {
    if (own) localStorage.setItem(WORDS_KEY, JSON.stringify(remember(seen, own)));
  } catch { /* private window */ }
  if (film.eyes) film.eyes.kills = kills;
  return tags.some(Boolean) ? { tags, also } : null;
}
/** The modes whose counters are on a line under the strip, or a mode nobody told. */
const LINE = new Set(["tower", "rainmaker", undefined, null]);
/** The bubble that says who did it is only looked for while somebody is down on the side of the camera. @param {any} now what the tracker has just seen */
export const lookFor = (now) => !!now && now.down.some((d, k) => d && k > 3 === !!now.turned);

export async function seek(v, t) {
  const to = Math.min(Math.max(t, 0), Math.max(0, v.total - 0.05));
  if (Math.abs(v.currentTime - to) < 0.01 && v.readyState >= 2) return;
  // A file without its index yet is read up to that place, the first time.
  const done = once(v, "seeked", Number.isFinite(v.duration) ? 12_000 : 90_000);
  v.currentTime = to;
  await done;
}

export const lastRect = () => {
  try {
    const r = JSON.parse(localStorage.getItem(RECT_KEY));
    return r && r.w > 0.3 ? r : null;
  } catch {
    return null;
  }
};
export const keepRect = (r) => {
  try {
    localStorage.setItem(RECT_KEY, JSON.stringify(r));
  } catch { /* private window: found again next time */ }
};

/** Where the clock shows 0:00 around `t`, with the game's place; null when no match is on screen then. */
export async function clockAround(v, t, check) {
  const frames = [], small = canvas(SMALL.w, SMALL.h);
  for (const d of [0, 4, 8, 13, 19]) {
    if (t + d >= v.total) break;
    check();
    await seek(v, t + d);
    const bmp = await createImageBitmap(v);
    small.drawImage(bmp, 0, 0, SMALL.w, SMALL.h);
    const g = canvas(STRIP.w, STRIP.h), W = bmp.width, H = bmp.height;
    frames.push({
      t: v.currentTime, small: small.getImageData(0, 0, SMALL.w, SMALL.h).data, bmp,
      strip: (r) => {
        const k = (r.w * W) / 1280, kv = (r.w * H) / 720;
        g.drawImage(bmp, r.x * W + STRIP.x * k, r.y * H + STRIP.y * kv, STRIP.w * k, STRIP.h * kv, 0, 0, STRIP.w, STRIP.h);
        return g.getImageData(0, 0, STRIP.w, STRIP.h).data;
      },
    });
  }
  try {
    return frames.length >= 3 ? await locate(frames, SMALL.w, SMALL.h, { first: lastRect(), rest }) : null;
  } finally {
    for (const f of frames) f.bmp.close();
  }
}

/** All the matches of a recording, when the times do not say where this one is: a look every fifteen seconds. */
async function survey(v, rect, check, onProgress) {
  const zeros = [];
  for (let t = 5; t < v.total; t += 15) {
    check();
    await seek(v, t);
    const c = readClock(stripOf(v, rect));
    onProgress?.({ step: "search", part: t / v.total });
    if (!c || c.sure < 0.9) continue;
    const z = v.currentTime + c.sec + 0.5, known = zeros.find((x) => Math.abs(x.z - z) < 2);
    if (known) known.n++;
    else zeros.push({ z, n: 1 });
  }
  return zeros.filter((x) => x.n >= 3).map((x) => x.z);
}

/**
 * The shift between the times of SplatNet and the recording that explains the most matches seen. `near`: the matches around this one.
 * @param {number[]} zeros @param {{ at: number, length: number }[]} near starts, in seconds of the recording as first supposed
 */
export function bestShift(zeros, near) {
  let best = null;
  for (const z of zeros) {
    for (const m of near) {
      const shift = z - m.length - m.at, n = zeros.filter((x) => near.some((q) => Math.abs(x - q.length - q.at - shift) < 3)).length;
      if (!best || n > best.n || (n === best.n && Math.abs(shift) < Math.abs(best.shift))) best = { shift, n };
    }
  }
  return best;
}

/** The pictures of the weapons, made ready to be compared with an icon. @param {{ weaponId: string, weaponImg: string | null }[]} players */
export async function pictures(players) {
  const out = new Map();
  await Promise.all(players.map(async (p) => {
    if (!p.weaponImg || out.has(p.weaponId)) return;
    try {
      const bmp = await createImageBitmap(await (await fetch(p.weaponImg)).blob()), g = canvas(bmp.width, bmp.height);
      g.drawImage(bmp, 0, 0);
      out.set(p.weaponId, prepare(g.getImageData(0, 0, bmp.width, bmp.height)));
      bmp.close();
    } catch { /* not on this PC yet: the deaths alone will tell */ }
  }));
  return out;
}

/** The pictures of the abilities, made ready to be compared with those of the opened map. @param {{ id: string, img: string | null }[]} powers @returns {Promise<Map<string, Float32Array>>} */
export async function abilities(powers) {
  const out = new Map();
  await Promise.all(powers.map(async (p) => {
    if (!p.img) return;
    try {
      const bmp = await createImageBitmap(await (await fetch(p.img)).blob()), g = canvas(bmp.width, bmp.height);
      g.drawImage(bmp, 0, 0);
      out.set(p.id, readyAbility(g.getImageData(0, 0, bmp.width, bmp.height)));
      bmp.close();
    } catch { /* not on this PC yet */ }
  }));
  return out;
}

/** Plays from `from` to `to` as fast as the PC follows, calling `see` about four times per second of the video. */
export async function watch(v, rect, from, to, see, check) {
  await seek(v, from);
  const speed = new Speed();
  let last = -1;
  v.playbackRate = speed.rate;
  const step = (t) => {
    last = t;
    // Nothing more to see: the match is over.
    if (see(t) === false) last = to;
  };
  while (last < to && !v.ended) {
    check();
    if (document.hidden || !v.requestVideoFrameCallback) {
      // Behind another window nothing is drawn: from picture to picture then, slower but just as well.
      v.pause();
      await seek(v, Math.max(last, from) + EVERY);
      if (v.currentTime <= last) break;
      step(v.currentTime);
      continue;
    }
    if (v.paused) await v.play().catch(() => {});
    const t = await new Promise((ok) => {
      const timer = setTimeout(() => {
        v.cancelVideoFrameCallback(id);
        ok(null);
      }, 1500), id = v.requestVideoFrameCallback((_, m) => {
        clearTimeout(timer);
        ok(m.mediaTime);
      });
    });
    if (t !== null && t - last < EVERY * 0.9) continue;
    const followed = t !== null && (last < 0 || speed.came(t - last));
    if (v.playbackRate !== speed.rate) v.playbackRate = speed.rate;
    if (followed) {
      step(t);
      continue;
    }
    v.pause();
    await seek(v, Math.max(last, from) + EVERY);
    if (v.currentTime <= last) break;
    step(v.currentTime);
  }
  v.pause();
}

/**
 * @param {{ rule: string, duration: number, playedAt?: string, players: any[], video: { id: string, base: number, at: number, by: string, ends: number, found: boolean }, near: { at: number, rule: string }[] }} m
 * what /api/film/<match> gives; `near` in seconds from this match's start
 * `replay`: the game's replay, seen through anybody's eyes
 * @returns the film, how far the recording's clock is from SplatNet's, and whether the film agrees with SplatNet
 */
export async function readMatch(m, { onProgress, signal, src = `/api/videos/${m.video.id}`, replay = false } = {}) {
  const check = () => {
    if (signal?.aborted) throw new ReadError("stopped");
  };
  const v = await openVideo(src, m.video.by === "end" || !m.playedAt ? null : m.video.base + (m.video.ends - Date.parse(m.playedAt)) / 1000), L = lengthOf(m.rule);
  try {
    onProgress?.({ step: "search", part: 0 });
    // Only the end of the recording was known: its length now says when it began.
    let at = m.video.by === "end" && Number.isFinite(v.duration) && !m.video.found ? m.video.at + (v.duration - 4 * 3600) : m.video.at;
    const mid = Math.min(25, m.duration * 0.25), tries = m.video.found ? [mid, mid + 40] : [mid, mid + 45, mid + 90, mid - 60, mid + 150];
    let hit = null;
    for (const d of tries) {
      if (at + d < 0 || at + d > v.total - 8) continue;
      const r = await clockAround(v, at + d, check);
      if (r && Math.abs(r.zero - L - at) < (m.video.found ? 25 : 170)) {
        hit = r;
        break;
      }
      hit ??= null;
      if (r) keepRect(r.rect);
    }
    if (!hit) {
      const rect = lastRect() ?? { x: 0, y: 0, w: 1 }, zeros = await survey(v, rect, check, onProgress);
      const best = bestShift(zeros, [{ at, length: L }, ...(m.near ?? []).map((x) => ({ at: at + x.at, length: lengthOf(x.rule) }))]);
      if (!best || (best.n < 2 && zeros.length > 1) || Math.abs(best.shift) > 12 * 3600) throw new ReadError("no_match");
      const zero = zeros.find((z) => Math.abs(z - L - at - best.shift) < 3);
      if (zero === undefined) throw new ReadError("no_match");
      hit = { rect, zero };
    }
    keepRect(hit.rect);
    const start = hit.zero - L, shift = start - m.video.base, films = [], tracker = new Tracker({ onMatch: (f) => films.push(f), rule: m.rule }), line = LINE.has(m.rule);
    const art = pictures(m.players), end = start + m.duration, eyes = new Eyes(), causes = new Causes(), eye = eyeOn(v, hit.rect), map = mapWatch(eye, tracker);
    if (!replay) Object.assign(map.cards, await linesBefore(v, hit.rect, start, check));
    await watch(v, hit.rect, Math.max(0, start - 1.5), Math.min(end + 2.5, v.total - 0.1), (t) => {
      const now = tracker.add(t, eye.strip(), line ? eye.part(RAIL) : null);
      eyes.add(t, eye.part(GAUGE), eye.part(FEED));
      if (lookFor(now)) causes.add(t, eye.part(CAUSE));
      map.look(t, now);
      onProgress?.({ step: "read", part: Math.min(1, Math.max(0, (t - start) / m.duration)) });
    }, check);
    tracker.end();
    const raw = films.sort((a, b) => b.to - b.from - (a.to - a.from))[0];
    if (!raw) throw new ReadError("not_seen");
    if (!replay) raw.eyes = eyes.between(raw.zero, raw.from, raw.to);
    const lib = await art, seen = new Map();
    const like = (k, p) => {
      const id = `${k}|${p.weaponId}`;
      if (!seen.has(id)) seen.set(id, raw.art[k] && raw.ink[k < 4 ? 0 : 1] && lib.has(p.weaponId) ? likeness(raw.art[k].px, raw.ink[k < 4 ? 0 : 1], lib.get(p.weaponId)) : null);
      return seen.get(id);
    };
    const film = settle(raw, m, like, replay);
    if (!film) throw new ReadError("not_seen");
    const by = blame(causes.all().map((c) => ({ ...c, t: c.t - raw.zero + L })), film, (k) => lib.get(m.players.find((p) => p.ord === film.who[k])?.weaponId));
    if (by.length) film.by = by;
    const me = m.players.find((p) => p.isSelf)?.ord ?? null, tags = replay ? null : tagsOf({ words: eyes.words(raw.zero, raw.from, raw.to), cards: map.cards }, film, me === null ? null : film.who.indexOf(me), L);
    // The clock seen all along the match places it to a few hundredths of a second.
    const exact = Math.abs(raw.zero - L - start) < 2 ? raw.zero - L : start;
    return { film, tags: tags?.tags ?? null, also: tags?.also ?? null, look: map.cards.mode, shift: Math.round((exact - m.video.base) * 100) / 100, start: exact, length: Number.isFinite(v.duration) ? Math.round(v.duration) : null, trusted: trusted(film) };
  } finally {
    closeVideo(v);
  }
}

/** Seconds between two looks at a recording nobody knows, and how many of them at most. */
const LOOK = 4.1, LOOKS = 900;

/**
 * A match in another recording: a teammate's, or the game's replay filmed later through one player's eyes, then another's.
 * @param {string} src @param {{ rule: string, duration: number, film: any, players: any[] }} m what /api/film/<match> gives
 * @param {{ onProgress?: (p: { step: "search" | "read", part: number }) => void, signal?: AbortSignal, around?: number | null, length?: number | null }} [o] `length`: of a file still being written; `around`: where the
 *   times of the file put the match, in seconds, when they tell
 * @returns {Promise<{ place: number | null, segs: [number, number, number][], ready: any[], gauge: any[], kills: number[], swapped: boolean, agree: number }[]>} one per pair of eyes
 */
export async function readView(src, m, { onProgress, signal, around = null, length = null } = {}) {
  const check = () => {
    if (signal?.aborted) throw new ReadError("stopped");
  };
  const v = await openVideo(src, length), L = lengthOf(m.rule), D = v.total;
  try {
    const a = around === null ? 0 : Math.max(0, around - 600), b = around === null ? D : Math.min(D, around + m.duration + 600), step = Math.max(LOOK, (b - a) / LOOKS);
    onProgress?.({ step: "search", part: 0 });
    let rect = null;
    for (const f of around === null ? [0.5, 0.3, 0.7, 0.15, 0.85, 0.05] : [0.5, 0.62, 0.38, 0.75, 0.25]) {
      rect = (await clockAround(v, Math.max(0, a + (b - a) * f - 10), check))?.rect ?? null;
      if (rect) break;
    }
    if (!rect) throw new ReadError("no_match");
    const looks = [];
    for (let t = a + 0.5; t < b; t += step) {
      check();
      await seek(v, t);
      const px = stripOf(v, rect), c = readClock(px);
      onProgress?.({ step: "search", part: (t - a) / (b - a) });
      if (c && c.sure > 0.75) looks.push({ t: v.currentTime, sec: c.sec, dead: readHud(px).icons.map((i) => i.dead > 0.45) });
    }
    const film = m.film ?? null, found = placeMatch(stretches(looks), film, { L, len: m.duration, step, end: D });
    if (!found) throw new ReadError("no_match");
    // Then each stretch as it is played, for the gauge and the splats of whoever is followed.
    const total = found.segs.reduce((n, [x, y]) => n + y - x, 0), out = [], lib = film ? await pictures(m.players) : null, told = [];
    let before = 0;
    for (const seg of found.segs) {
      const [x, y, m0] = seg, eyes = new Eyes(), causes = new Causes();
      await watch(v, rect, x, y, (t) => {
        eyes.add(t, partOf(v, rect, GAUGE), partOf(v, rect, FEED));
        // The game says who did it to whoever is followed: worth a look for a few seconds after each fall.
        if (film?.down.some((l) => l.some(([a]) => t - x + m0 - a > -0.8 && t - x + m0 - a < 4))) causes.add(t, partOf(v, rect, CAUSE));
        onProgress?.({ step: "read", part: Math.min(1, (before + t - x) / total) });
      }, check);
      before += y - x;
      if (film) told.push(...blame(causes.all().map((c) => ({ ...c, t: c.t - x + m0 })), film, (k) => lib.get(m.players.find((p) => p.ord === film.who[k])?.weaponId)));
      const e = eyes.between(x - m0, Math.max(0, m0), Math.min(m.duration, m0 + y - x));
      out.push({ place: film ? whoseEyes(film, e, [[m0, m0 + y - x]]) : null, segs: [seg], e });
    }
    // A short stretch tells little: between a pause and a jump it is the same pass as its neighbour, unless the match started again.
    const near = (a, b) => a && b && b.segs[0][0] - a.segs[0][1] < 40 && !(b.segs[0][2] < 15 && a.segs[0][2] + a.segs[0][1] - a.segs[0][0] > m.duration * 0.6);
    for (let turn = 0; turn < out.length; turn++) out.forEach((o, i) => (o.place ??= (near(out[i - 1], o) ? out[i - 1].place : null) ?? (near(o, out[i + 1]) ? out[i + 1].place : null)));
    // The stretches through the same eyes are one view.
    const views = [];
    for (const o of out) {
      const same = views.find((w) => w.place === o.place);
      if (same) {
        same.segs.push(...o.segs);
        const last = same.e.gauge.at(-1)?.[0] ?? -1;
        same.e = { ready: [...same.e.ready, ...o.e.ready], gauge: [...same.e.gauge, ...o.e.gauge.filter(([t]) => t > last)], kills: [...new Set([...same.e.kills, ...o.e.kills.filter((t) => !same.e.kills.some((k) => Math.abs(k - t) < 1))])].sort((p, q) => p - q) };
      } else views.push(o);
    }
    return Object.assign(views.map((w) => ({ place: w.place, segs: w.segs, ...w.e, swapped: found.swapped, agree: found.agree })), { by: film ? moreBlame(film.by, told) : null });
  } finally {
    closeVideo(v);
  }
}

/** Whose eyes a view shows, as far as the film tells, and what they did. @param {any} film @param {Awaited<ReturnType<typeof readView>>[number]} view */
export function nameView(film, view) {
  const place = view.place ?? whoseEyes(film, view, view.segs.map(([a, b, m]) => [m, m + b - a])), side = place === null ? Number(view.swapped) : place < 4 ? 0 : 1;
  return { who: place === null ? null : film.who[place], segs: view.segs, eyes: { gauge: view.gauge, kills: victims(view.kills, film.down, side) } };
}
