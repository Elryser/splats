// The second look at a recording (1.9.6), slower than the first one: the way of whoever films on the plan, from the pictures alone, with the map closed; and
// before that the stage, for a match nobody knows, from the view the game gives of all of it before the start and behind the result.
import { clockAround, closeVideo, lastRect, openVideo, ReadError, seek, stripOf } from "./film_reader.js";
import { readClock } from "./vision/hud.js";
import { SIZE, Steps } from "./vision/steps.js";
import { groundOf, livesOf, packed, trailOf } from "./vision/trail.js";
import { dotsOf, H, stageFromAbove, W } from "./vision/above.js";
import { planIndex, planOf, shapesOf } from "./plans.js";

const canvas = (w, h) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c.getContext("2d", { willReadFrequently: true });
};
const rest = () => new Promise((r) => setTimeout(r));
/** The game's picture alone, at the size that is asked. */
const drawn = (g, v, rect, w, h) => {
  const vw = v.videoWidth, vh = v.videoHeight, k = rect.w * vw;
  g.drawImage(v, rect.x * vw, rect.y * vh, k, (k * 9) / 16, 0, 0, w, h);
  return g.getImageData(0, 0, w, h).data;
};
/** Nothing is drawn behind another window: the reading waits for the page to be seen again. */
const shown = (check) => new Promise((ok, no) => {
  if (!document.hidden) return ok();
  const timer = setInterval(() => {
    try {
      check();
    } catch (e) {
      done();
      no(e);
    }
  }, 500), done = () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", look);
  }, look = () => {
    if (document.hidden) return;
    done();
    ok();
  };
  document.addEventListener("visibilitychange", look);
});

/** Pictures wanted for one second of the match: under the first figure the eye turns too much between two of them, over the second one the PC works for nothing. */
const LEAST = 12, MOST = 22, SPEEDS = [1, 1.5, 2, 3, 4, 6];
/** Plays from `from` to `to` as fast as the PC follows with enough pictures. The speed that held is kept for the next stretch. */
export class Stroll {
  #at = 2;
  /** @param {(t: number) => void} see called for each picture */
  async go(v, from, to, see, check) {
    await seek(v, from);
    let last = -1, seen = [];
    const step = (t) => {
      if (t <= last) return;
      if (last >= 0) seen.push(t - last);
      last = t;
      see(t);
      if (seen.length < 24) return;
      const rate = 1 / seen.sort((a, b) => a - b)[14];
      seen = [];
      if (rate < LEAST && this.#at) this.#at--;
      else if (rate > MOST && this.#at < SPEEDS.length - 1) this.#at++;
      v.playbackRate = SPEEDS[this.#at];
    };
    v.playbackRate = SPEEDS[this.#at];
    while (last < to && !v.ended) {
      check();
      if (document.hidden) {
        v.pause();
        await shown(check);
      }
      if (v.paused) await v.play().catch(() => {});
      const t = await new Promise((ok) => {
        const timer = setTimeout(() => {
          v.cancelVideoFrameCallback?.(id);
          ok(null);
        }, 1500), id = v.requestVideoFrameCallback((_, m) => {
          clearTimeout(timer);
          ok(m.mediaTime);
        });
      });
      if (t === null && !document.hidden && v.currentTime <= last) break;
      if (t !== null) step(t);
    }
    v.pause();
  }
}

const drawings = new Map();
/** The 25 stages as they are compared with a view from above, in the mode given. @param {string | null} rule */
export function groundPlans(rule) {
  const key = rule ?? "turf";
  if (!drawings.has(key)) drawings.set(key, (async () => {
    const index = await planIndex(), plans = [];
    for (const no of Object.keys(index)) {
      const r = index[no].rules[key] ? key : "turf";
      plans.push({ no: Number(no), dots: dotsOf(await shapesOf(Number(no), r, index[no].rules[r].states[0]), index[no]) });
    }
    return plans;
  })().catch((e) => {
    drawings.delete(key);
    throw e;
  }));
  return drawings.get(key);
}
/** The views from above of one match, one after the other: far ahead of the others, or seen twice, it is that stage. */
export class Above {
  said = new Map();
  /** @type {number | null} */
  no = null;
  /** @param {Uint8ClampedArray} px a picture of `W` by `H` @param {any[]} plans @param {"start" | "end"} when */
  async see(px, plans, when) {
    const got = await stageFromAbove(px, plans, when, rest);
    if (!got) return this.no;
    const n = (this.said.get(got.no) ?? 0) + (got.note > 1.6 * got.second && got.note > 18 ? 2 : 1);
    this.said.set(got.no, n);
    if (n >= 2) this.no = got.no;
    return this.no;
  }
  /** The only one that was ever said, when nothing better came. */
  get only() {
    return this.no ?? (this.said.size === 1 ? [...this.said.keys()][0] : null);
  }
}
/**
 * The stage of a match nobody named, from the pictures where all of it is seen from above.
 * @param {HTMLVideoElement} v @param {{ x: number, y: number, w: number }} rect @param {number | null} start when the match begins in the recording @param {number | null} end when it ends; null
 * for one of them: not looked at @param {string | null} rule @returns {Promise<number | null>} its number
 */
export async function findStage(v, rect, start, end, rule, check, onProgress) {
  const plans = await groundPlans(rule), g = canvas(W, H), above = new Above();
  // Before the start the clock waits while the stage is shown; the result comes a few seconds after the last whistle.
  const looks = [...(start === null ? [] : [-0.7, -1.4, -2.1, -0.2, -3].map((d) => [start + d, "start"])), ...(end === null ? [] : [4, 5.5, 7, 8.5, 10, 12, 14].map((d) => [end + d, "end"]))];
  for (const [i, [t, when]] of looks.entries()) {
    if (t < 0 || t > v.total - 0.05) continue;
    check();
    await seek(v, t);
    onProgress?.(i / looks.length);
    if (await above.see(drawn(g, v, rect, W, H), plans, when)) return above.no;
  }
  return above.only;
}

/** Seconds of the match between two looks at the clock: while it is hidden, the map is open or something else is on the screen. */
const PEEK = 0.3;
/**
 * The way of one player, through their own eyes.
 * @param {string} src @param {{ segs: [number, number, number][], film: any, place: number, stage: number, rule: string, length?: number | null }} o `segs`: from, to and second of the match, as the views have them
 * @returns {Promise<number[][]>} the trail as it is kept
 */
export async function readTrail(src, { segs, film, place, stage, rule, length = null }, { onProgress, signal } = {}) {
  const check = () => {
    if (signal?.aborted) throw new ReadError("stopped");
  };
  const info = await planOf(stage);
  if (!info?.rules[rule]) return [];
  const r = info.rules[rule], ground = groundOf(await shapesOf(stage, rule, r.states[0]), info), v = await openVideo(src, length);
  try {
    const [a0, b0] = segs[0];
    let rect = lastRect();
    const clear = async (q) => {
      let n = 0;
      for (const part of [0.2, 0.45, 0.7]) {
        await seek(v, a0 + (b0 - a0) * part);
        if ((readClock(stripOf(v, q))?.sure ?? 0) > 0.8) n++;
      }
      return n > 1;
    };
    if (!rect || !await clear(rect)) rect = (await clockAround(v, a0 + (b0 - a0) * 0.3, check))?.rect ?? rect;
    if (!rect) throw new ReadError("no_match");
    const lives = livesOf(film, place), parts = segs.flatMap(([a, b, m]) => lives.flatMap(([x, y]) => {
      const from = Math.max(x, m), to = Math.min(y, m + b - a);
      return to - from > 1.5 ? [[from, to, a - m]] : [];
    })), total = parts.reduce((n, [x, y]) => n + y - x, 0), g = canvas(SIZE.w, SIZE.h), eye = new Steps(), stroll = new Stroll();
    let steps = [], before = 0, tell = 0;
    for (const [from, to, shift] of parts) {
      let peek = -1, hidden = 0;
      eye.cut();
      await stroll.go(v, from + shift, to + shift, (time) => {
        const t = time - shift;
        if (t - peek >= PEEK) {
          peek = t;
          const c = readClock(stripOf(v, rect));
          if (c && c.sure > 0.6) {
            if (hidden > 1) eye.cut();
            hidden = 0;
          } else if (++hidden === 2) {
            // It has been hidden since the look before: what was measured meanwhile was no way walked.
            steps = steps.filter((s) => s.t < t - 2 * PEEK - 0.05);
            eye.cut();
          }
        }
        if (hidden > 1) return;
        const s = eye.next(t, drawn(g, v, rect, SIZE.w, SIZE.h));
        if (s) steps.push(s);
        if (performance.now() - tell > 200) tell = performance.now(), onProgress?.(Math.min(1, (before + t - from) / total));
      }, check);
      before += to - from;
      await rest();
    }
    const base = r.base[place < 4 ? 0 : 1], centre = [(r.base[0][0] + r.base[1][0]) / 2, (r.base[0][1] + r.base[1][1]) / 2];
    return packed(trailOf({ ground, base, centre, lives, steps }));
  } finally {
    closeVideo(v);
  }
}
