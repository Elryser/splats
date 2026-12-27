// Reading a match in one of the player's recordings (1.9.5). The video plays fast and unseen in this page; a few times per second of
// the match, the strip at the top of the picture is read. Nothing leaves the PC and no picture is kept. The recording is found by
// its times, then the game's own clock says exactly where the match begins in it.
import { prepare, likeness } from "./vision/icons.js";
import { locate } from "./vision/locate.js";
import { readClock, STRIP } from "./vision/hud.js";
import { Tracker } from "./vision/track.js";
import { lengthOf, settle, trusted } from "./vision/settle.js";

/** Pictures wanted per second of match, and how fast the video goes for it. */
const EVERY = 0.24, FAST = 16, SLOW = 2;
const SMALL = { w: 640, h: 360 };
const RECT_KEY = "splats.gameRect";

export class ReadError extends Error {
  /** @param {"cant_play" | "no_match" | "not_seen" | "stopped"} code */
  constructor(code) {
    super(code);
    this.code = code;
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

export async function openVideo(src) {
  const v = document.createElement("video");
  Object.assign(v, { muted: true, preload: "auto", playsInline: true, src });
  const ok = await Promise.race([once(v, "loadedmetadata", 20_000), once(v, "error", 20_000).then((e) => !e)]);
  if (!ok || !v.videoWidth) throw new ReadError("cant_play");
  return v;
}
export function closeVideo(v) {
  v.pause();
  v.removeAttribute("src");
  v.load();
}

const strip = canvas(STRIP.w, STRIP.h);
/** The strip of what the video shows, for a game placed at `rect` in it. */
export function stripOf(v, rect, g = strip) {
  const W = v.videoWidth, H = v.videoHeight, k = (rect.w * W) / 1280, kv = (rect.w * H) / 720;
  g.drawImage(v, rect.x * W + STRIP.x * k, rect.y * H + STRIP.y * kv, STRIP.w * k, STRIP.h * kv, 0, 0, STRIP.w, STRIP.h);
  return g.getImageData(0, 0, STRIP.w, STRIP.h).data;
}

async function seek(v, t) {
  const to = Math.min(Math.max(t, 0), Math.max(0, v.duration - 0.05));
  if (Math.abs(v.currentTime - to) < 0.01 && v.readyState >= 2) return;
  const done = once(v, "seeked", 12_000);
  v.currentTime = to;
  await done;
}

const lastRect = () => {
  try {
    const r = JSON.parse(localStorage.getItem(RECT_KEY));
    return r && r.w > 0.3 ? r : null;
  } catch {
    return null;
  }
};
const keepRect = (r) => {
  try {
    localStorage.setItem(RECT_KEY, JSON.stringify(r));
  } catch { /* private window: found again next time */ }
};

/** Where the clock shows 0:00 around `t`, with the game's place; null when no match is on screen then. */
async function clockAround(v, t, check) {
  const frames = [], small = canvas(SMALL.w, SMALL.h);
  for (const d of [0, 4, 8, 13, 19]) {
    if (t + d >= v.duration) break;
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
  for (let t = 5; t < v.duration; t += 15) {
    check();
    await seek(v, t);
    const c = readClock(stripOf(v, rect));
    onProgress?.({ step: "search", part: t / v.duration });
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

/** Whose weapon is on each icon. */
async function pictures(players) {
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

/** Plays from `from` to `to` as fast as the PC follows, giving the strip to `see` about four times per second of the video. */
async function watch(v, rect, from, to, see, check) {
  await seek(v, from);
  let last = -1, rate = FAST, slow = 0;
  v.playbackRate = rate;
  const step = (t) => {
    if (t - last < EVERY * 0.9) return;
    if (last >= 0 && t - last > 0.6) slow++;
    last = t;
    see(t, stripOf(v, rect));
    // The PC does not follow: slower, so that enough pictures are seen.
    if (slow >= 4 && rate > SLOW) {
      slow = 0;
      v.playbackRate = rate = Math.max(SLOW, rate / 2);
    }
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
    if (t === null) {
      v.pause();
      await seek(v, Math.max(last, from) + EVERY);
      if (v.currentTime <= last) break;
      step(v.currentTime);
    } else step(t);
  }
  v.pause();
}

/**
 * @param {{ rule: string, duration: number, players: any[], video: { id: string, base: number, at: number, by: string, ends: number, found: boolean }, near: { at: number, rule: string }[] }} m
 * what /api/film/<match> gives; `near` in seconds from this match's start
 * @returns the film, how far the recording's clock is from SplatNet's, and whether the film agrees with SplatNet
 */
export async function readMatch(m, { onProgress, signal, src = `/api/videos/${m.video.id}` } = {}) {
  const check = () => {
    if (signal?.aborted) throw new ReadError("stopped");
  };
  const v = await openVideo(src), L = lengthOf(m.rule);
  try {
    onProgress?.({ step: "search", part: 0 });
    // Only the end of the recording was known: its length now says when it began.
    let at = m.video.by === "end" && Number.isFinite(v.duration) && !m.video.found ? m.video.at + (v.duration - 4 * 3600) : m.video.at;
    const mid = Math.min(25, m.duration * 0.25), tries = m.video.found ? [mid, mid + 40] : [mid, mid + 45, mid + 90, mid - 60, mid + 150];
    let hit = null;
    for (const d of tries) {
      if (at + d < 0 || at + d > v.duration - 8) continue;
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
    const start = hit.zero - L, shift = start - m.video.base, films = [], tracker = new Tracker({ onMatch: (f) => films.push(f) });
    const art = pictures(m.players), end = start + m.duration;
    await watch(v, hit.rect, Math.max(0, start - 1.5), Math.min(end + 2.5, v.duration - 0.1), (t, px) => {
      tracker.add(t, px);
      onProgress?.({ step: "read", part: Math.min(1, Math.max(0, (t - start) / m.duration)) });
    }, check);
    tracker.end();
    const raw = films.sort((a, b) => b.to - b.from - (a.to - a.from))[0];
    if (!raw) throw new ReadError("not_seen");
    const lib = await art, seen = new Map();
    const like = (k, p) => {
      const id = `${k}|${p.weaponId}`;
      if (!seen.has(id)) seen.set(id, raw.art[k] && raw.ink[k < 4 ? 0 : 1] && lib.has(p.weaponId) ? likeness(raw.art[k].px, raw.ink[k < 4 ? 0 : 1], lib.get(p.weaponId)) : null);
      return seen.get(id);
    };
    const film = settle(raw, m, like);
    if (!film) throw new ReadError("not_seen");
    return { film, shift: Math.round(shift * 10) / 10, start, trusted: trusted(film) };
  } finally {
    closeVideo(v);
  }
}
