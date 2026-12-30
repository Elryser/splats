// Watching a stream (1.9.5): the player chooses the window that shows it, and this page looks at it a few times per second. The game is found in
// it wherever it is and whatever its size; only the parts that tell something are read, nothing is recorded and nothing leaves the PC. What
// it shows is followed by vision/watcher.js.
import { locate, sampler } from "./vision/locate.js";
import { STRIP } from "./vision/hud.js";
import { GAUGE } from "./vision/gauge.js";
import { FEED } from "./vision/feed.js";
import { RAIL } from "./vision/rail.js";
import { CAUSE } from "./vision/cause.js";
import { H, W } from "./vision/above.js";
import { Motion } from "./vision/motion.js";
import { NAME, StageName } from "./vision/stage_name.js";
import { better, Field } from "./vision/field.js";
import { fitted } from "./vision/under.js";
import { Watcher, WHOLE } from "./vision/watcher.js";
import { SIZE } from "./vision/steps.js";

/** Seconds between two looks, and between the pictures of a search. */
const EVERY = 0.12, APART = 0.85, PICTURES = 5;
/** The first search does with less (1.9.7): enough for the clock to change once. */
const QUICK = { apart: 0.42, pictures: 4 };
/** Without a clock for this long the game may have moved in the window; then how long before the next search, further apart each time. */
const GONE = 14, AGAIN = [4, 6, 9, 14, 20, 30];
/** The picture that is compared with the 25 stages, and seconds between two of them. */
const ABOVE = { w: W, h: H }, WIDE = 0.8;
/** Between two looks at the name of the next map, while no match is on; between two looks at what moves in the window, while no clock has said where the game is (1.9.8). */
const NAMED = 0.4, MOVES = { soon: 0.25, first: 48, later: 1 };
/** Between two pictures for whoever follows the way of the player (1.9.8): under twelve a second the eye turns too much from one to the next. The window gives twenty: every one of them, or it would be ten. */
const STEP = 0.045;
const SMALL = { w: 960, h: 540 }, TINY = { w: 64, h: 36 }, LARGE = 1920;
/** Under this width, in dots of the window, the small numbers above the icons are not read. */
export const FINE = 1000;
const KEY = "splats.streamRect";

const canvas = (w, h) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c.getContext("2d", { willReadFrequently: true });
};
const clock = () => performance.now() / 1000;
/** Lets the page breathe. Behind another window its timers slow down to one per second; a message does not. */
const rest = () => new Promise((ok) => {
  const c = new MessageChannel();
  c.port1.onmessage = () => {
    c.port1.close();
    ok();
  };
  c.port2.postMessage(0);
});

/** Whether this browser can share a window with a page. A phone cannot. */
export const canWatch = () => !!navigator.mediaDevices?.getDisplayMedia;

/** The captured picture inside the smallest 16:9 one that holds it, at the top left: the game is then at the same place whatever the window's shape. */
export const frameOf = (w, h) => Math.max(w, (h * 16) / 9);

export class StreamReader {
  /** `onWide`: the whole stage may be on the picture, seen from above; `i`: the match it belongs to. @param {{ onLook?: () => void, onWide?: (px: Uint8ClampedArray, when: "start" | "end", i: number, fresh: boolean) => void, onMatch?: (raw: any, i: number) => void, onBetter?: (raw: any, i: number) => void, onJudged?: (won: 0 | 1 | null, i: number) => void, onNamed?: (no: number, i: number) => void, onEnd?: () => void,
   *   onOpened?: (px: Uint8ClampedArray, t: number) => void, onStep?: (px: Uint8ClampedArray | null, t: number) => void }} on `onOpened`: the map is open, 1280 x 720; `onStep`: a small picture many times a second, once
   * `stepping` is set; null while the strip of icons is hidden (1.9.8) */
  constructor(on = {}) {
    this.on = on;
    this.watcher = new Watcher({ onMatch: (r) => this.give(r, this.watcher.done.length - 1), onBetter: (r, i) => this.give(r, i, true), onJudged: ({ won }) => this.on.onJudged?.(won, this.watcher.latest), onOpened: (px, t) => this.on.onOpened?.(px, t) });
    this.stepping = false;
    /** Whether the last look at the picture saw the strip of a match. */
    this.there = false;
    this.near = canvas(SIZE.w, SIZE.h);
    this.stepped = -9;
    /** The game's picture, brought once per look to the size everything is read at (1.9.7): its parts are taken from there. */
    this.game = canvas(WHOLE.w, WHOLE.h);
    this.drawn = false;
    /** How long the last look took, in seconds. */
    this.spent = 0;
    this.small = canvas(SMALL.w, SMALL.h);
    this.tiny = canvas(TINY.w, TINY.h);
    this.above = canvas(ABOVE.w, ABOVE.h);
    this.wideAt = -9;
    /** Reads the name of the next map, once the names are there. @type {StageName | null} */
    this.name = null;
    /** @type {"start" | "end" | null} */
    this.wideWas = null;
    /** Whether the window still shows something new. @type {Motion | null} */
    this.motion = null;
    /** @type {{ x: number, y: number, w: number } | null} */
    this.rect = null;
    this.kept = null;
    /** Whether a clock was read there. Until then the place is only a guess: the video of the window, or where the game was the last time. */
    this.sure = false;
    this.field = new Field();
    this.size = { w: 0, h: 0 };
    /** "off", then "search" until the game is found, "wait" when no match is on, "read". */
    this.state = "off";
    this.last = -1;
    this.seen = -1e9;
    this.tries = 0;
    this.next = 0;
    /** @type {any[] | null} */
    this.shots = null;
    this.busy = false;
    this.preview = null;
  }

  /** Asks for the window. False when the player changes their mind. */
  async start() {
    let media;
    try {
      media = await navigator.mediaDevices.getDisplayMedia(/** @type {any} */ ({ video: { frameRate: { ideal: 20, max: 30 }, width: { ideal: 1920, max: 2560 }, height: { ideal: 1080, max: 1600 }, displaySurface: "window", cursor: "never" }, audio: false, selfBrowserSurface: "exclude", surfaceSwitching: "include", monitorTypeSurfaces: "include" }));
    } catch {
      return false;
    }
    await this.open(media);
    return true;
  }
  /** @param {MediaStream} media */
  async open(media) {
    this.stop(true);
    this.media = media;
    this.track = media.getVideoTracks()[0];
    this.label = this.track.label;
    this.state = "search";
    this.motion = new Motion(clock());
    this.track.addEventListener("ended", () => this.stop());
    // @ts-ignore: not in every browser's types yet
    const Taker = globalThis.MediaStreamTrackProcessor;
    if (Taker) this.pump(new Taker({ track: this.track, maxBufferSize: 1 }).readable.getReader());
    else await this.play();
  }
  /** Picture after picture, even when this page is behind another window. */
  async pump(reader) {
    const track = this.track;
    for (;;) {
      const { value: f, done } = await reader.read().catch(() => ({ value: null, done: true }));
      if (done || this.track !== track) {
        f?.close();
        return;
      }
      try {
        this.see(f, f.displayWidth, f.displayHeight);
      } catch (e) {
        console.error("a picture of the stream was not read", e);
      } finally {
        f.close();
      }
      await rest();
    }
  }
  /** Where the browser has nothing better: a video nobody sees. */
  async play() {
    const v = this.video = document.createElement("video"), track = this.track;
    Object.assign(v, { muted: true, playsInline: true, srcObject: this.media });
    await v.play().catch(() => {});
    const step = () => {
      if (this.track !== track) return;
      if (v.videoWidth) this.see(v, v.videoWidth, v.videoHeight);
      v.requestVideoFrameCallback ? v.requestVideoFrameCallback(step) : setTimeout(step, EVERY * 1000);
    };
    step();
  }

  /** What the window shows now. @param {any} f @param {number} w @param {number} h */
  see(f, w, h) {
    const now = clock();
    if (this.stepping && this.rect && this.state === "read" && now - this.stepped > STEP && w === this.size.w && h === this.size.h) this.step(f, now);
    // The page rests as long as it works: on a slow PC it stays quick to answer.
    if (now - this.last < Math.max(EVERY * 0.85, Math.min(0.4, this.spent * 2))) return;
    this.last = now;
    this.drawn = false;
    if (w !== this.size.w || h !== this.size.h) this.resized(w, h);
    if (now - (this.felt ?? -9) > 0.9) {
      this.felt = now;
      this.tiny.drawImage(f, 0, 0, TINY.w, TINY.h);
      this.motion?.see(now, this.tiny.getImageData(0, 0, TINY.w, TINY.h).data);
    }
    if (this.preview && now - (this.shown ?? -9) > 0.9) this.show(f, w, h, now);
    if (!this.sure && now - (this.guessed ?? -9) > (this.field.n < MOVES.first ? MOVES.soon : MOVES.later)) this.guess(f, now, w, h);
    if (this.rect) {
      const there = this.there = this.watcher.look(now, (a) => this.crop(f, a)), at = this.watcher.wide(now), fresh = at === "start" && this.wideWas !== "start", wide = this.on.onWide && (fresh || now - this.wideAt > WIDE) ? at : null;
      this.wideWas = at;
      if (wide) {
        this.wideAt = now;
        const g = this.above;
        g.drawImage(this.game.canvas, 0, 0, ABOVE.w, ABOVE.h);
        this.on.onWide(g.getImageData(0, 0, ABOVE.w, ABOVE.h).data, wide, wide === "end" ? this.watcher.latest : this.watcher.done.length, fresh);
      }
      this.title(f, now, there);
      this.settle(w, h);
      if (there) {
        if (!this.sure) this.sure = true, this.field.clear(), keep(w, h, this.rect);
        this.seen = now;
        this.tries = 0;
        this.state = "read";
      } else if (this.state === "read" && now - this.seen > 6) this.state = "wait";
    }
    if (!this.busy && now >= this.next && (!this.rect || now - this.seen > GONE)) this.shot(f, now, w, h);
    this.spent = clock() - now;
    this.on.onLook?.();
  }
  /** One small picture of the match that goes on, for the way of the player. */
  step(f, now) {
    this.stepped = now;
    const t = this.watcher.again ? null : this.watcher.time(now);
    if (t === null) return;
    // The strip, not the clock: there is none in overtime, and it cannot always be read. The map hides both.
    if (!this.there) return void this.on.onStep?.(null, t);
    const V = frameOf(this.size.w, this.size.h), r = /** @type {any} */ (this.rect);
    this.near.drawImage(f, r.x * V, (r.y * V * 9) / 16, r.w * V, (r.w * V * 9) / 16, 0, 0, SIZE.w, SIZE.h);
    this.on.onStep?.(this.near.getImageData(0, 0, SIZE.w, SIZE.h).data, t);
  }
  /** The line under the clock tells the game's place better than the search did (1.9.8): from the next picture on. */
  settle(w, h) {
    const m = this.watcher.cur, better = m?.fit && fitted(/** @type {any} */ (this.rect), m.fit);
    if (!m?.fit) return;
    m.fit = null;
    if (!better) return;
    this.rect = better;
    m.under = null;
    keep(w, h, better);
  }
  /** Before a match the game writes the name of its map (1.9.7). */
  title(f, now, there) {
    const name = this.name;
    if (!name) return;
    if (there || this.watcher.cur) return void (name.n && name.clear());
    if (now - (this.titled ?? -9) < NAMED) return;
    this.titled = now;
    const was = name.no, no = name.see(this.crop(f, NAME));
    if (no !== null && no !== was) this.on.onNamed?.(no, this.watcher.done.length);
  }
  /** Before the first clock, the game is where the video is (1.9.8): the names on the banners and the one of the stage come seconds before it. */
  guess(f, now, w, h) {
    this.guessed = now;
    const k = SMALL.w / frameOf(w, h), g = this.small;
    g.fillStyle = "#000";
    g.fillRect(0, 0, SMALL.w, SMALL.h);
    g.drawImage(f, 0, 0, w * k, h * k);
    this.field.add(g.getImageData(0, 0, SMALL.w, SMALL.h).data);
    const at = this.field.place(), to = at && better(this.kept, at);
    if (!to) return;
    this.rect = to;
    this.drawn = false;
  }
  resized(w, h) {
    this.size = { w, h };
    this.sure = false;
    this.field.clear();
    /** Where it was the last time in a window like this one. */
    this.rect = this.kept = kept(w, h);
    this.seen = this.rect ? clock() - GONE + 2 : -1e9;
    this.next = this.tries = 0;
    this.shots = null;
  }
  /** A part of the game's picture, as large as in a 1280 x 720 one. */
  crop(f, a) {
    if (!this.drawn) {
      this.drawn = true;
      const V = frameOf(this.size.w, this.size.h), r = /** @type {any} */ (this.rect);
      this.game.clearRect(0, 0, WHOLE.w, WHOLE.h);
      this.game.drawImage(f, r.x * V, (r.y * V * 9) / 16, r.w * V, (r.w * V * 9) / 16, 0, 0, WHOLE.w, WHOLE.h);
    }
    return this.game.getImageData(a.x, a.y, a.w, a.h).data;
  }
  /** Whether the picture has stopped: a video on pause, or a window wholly behind another one, that the browser no longer draws. */
  get stopped() {
    return this.state !== "off" && !!this.motion?.stopped(clock());
  }
  /** Whether the numbers above the icons are large enough to be read. */
  get fine() {
    return !!this.rect && this.rect.w * frameOf(this.size.w, this.size.h) >= FINE;
  }

  /** One more picture for the search of the game, which starts once there are enough. */
  shot(f, now, w, h) {
    this.shots ??= [];
    const quick = !this.tries;
    if (now - (this.shots.at(-1)?.t ?? -9) < (quick ? QUICK.apart : APART)) return;
    // The window whole, never larger than needed, and small for the first look.
    const V = frameOf(w, h), q = Math.min(1, LARGE / w), bw = Math.round(w * q), bh = Math.round(h * q), k = SMALL.w / V, g = this.small;
    if (this.large?.canvas.width !== bw || this.large.canvas.height !== bh) this.large = canvas(bw, bh);
    this.large.drawImage(f, 0, 0, bw, bh);
    g.fillStyle = "#000";
    g.fillRect(0, 0, SMALL.w, SMALL.h);
    g.drawImage(this.large.canvas, 0, 0, w * k, h * k);
    this.shots.push({ t: now, small: g.getImageData(0, 0, SMALL.w, SMALL.h).data, strip: sampler(this.large.getImageData(0, 0, bw, bh).data, bw, bh, V * q), size: `${w}x${h}` });
    if (this.shots.length >= (quick ? QUICK.pictures : PICTURES)) this.search(this.shots.splice(0));
  }
  async search(shots) {
    this.busy = true;
    this.shots = null;
    const { w, h } = this.size;
    try {
      const frames = shots.filter((s) => s.size === `${w}x${h}`);
      const hit = frames.length >= 3 ? await locate(frames, SMALL.w, SMALL.h, { first: this.rect ?? kept(w, h), rest, live: true }) : null;
      if (hit && this.size.w === w && this.size.h === h) {
        this.rect = hit.rect;
        this.sure = true;
        this.field.clear();
        keep(w, h, hit.rect);
        this.seen = clock();
      }
    } catch (e) {
      console.error("the game was not looked for in the stream", e);
    } finally {
      this.busy = false;
      this.next = clock() + AGAIN[Math.min(this.tries++, AGAIN.length - 1)];
    }
  }
  /** Looks for the game again now: the player has moved something. */
  retry() {
    this.next = this.tries = 0;
    if (this.state !== "read") {
      this.seen = -1e9;
      forget(this.size.w, this.size.h);
      this.rect = this.kept = null;
      this.sure = false;
      this.field.clear();
    }
  }

  /** The window in small; once the game is found, what is around it, with a frame. */
  show(f, w, h, now) {
    this.shown = now;
    const c = this.preview, g = c.getContext("2d"), V = frameOf(w, h), r = this.state === "search" ? null : this.rect;
    const game = r && { x: r.x * V, y: (r.y * V * 9) / 16, w: r.w * V, h: (r.w * V * 9) / 16 }, room = game ? game.w * 0.07 : 0;
    const from = game ? { x: game.x - room, y: game.y - room * 0.56, w: game.w + 2 * room, h: game.h + room * 1.12 } : { x: 0, y: 0, w, h }, k = Math.min(c.width / from.w, c.height / from.h), x0 = (c.width - from.w * k) / 2 - from.x * k, y0 = (c.height - from.h * k) / 2 - from.y * k;
    g.fillStyle = "#000";
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(f, x0, y0, w * k, h * k);
    if (!game) return;
    g.strokeStyle = this.state === "read" ? "#c8ff3d" : "#ffffff88";
    g.lineWidth = 5;
    g.strokeRect(x0 + game.x * k - 2, y0 + game.y * k - 2, game.w * k + 4, game.h * k + 4);
  }

  /** A match is over, or was seen again and better. */
  give(raw, i, again = false) {
    // Too small for its little numbers: better none than wrong ones.
    if (!this.fine) raw.charge = null;
    this.on[again ? "onBetter" : "onMatch"]?.(raw, i);
  }
  /** Where the picture is in the match, in seconds from the clock's 0:00. */
  time = () => this.watcher.time(clock());
  still = () => this.watcher.still(clock());
  /** @param {boolean} [quiet] nothing is said: another window takes its place */
  stop(quiet = false) {
    if (this.state === "off") return;
    this.watcher.close();
    this.track = null;
    for (const t of this.media?.getTracks() ?? []) t.stop();
    this.media = null;
    this.state = "off";
    if (!quiet) this.on.onEnd?.();
  }
}

const all = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {};
  } catch {
    return {};
  }
};
const write = (v) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch { /* private window: found again next time */ }
};
/** Where the game was the last time a window had this size. */
const kept = (w, h) => {
  const r = all()[`${w}x${h}`];
  return r && r.w > 0.2 ? r : null;
};
const keep = (w, h, rect) => write(Object.fromEntries([...Object.entries(all()).filter(([k]) => k !== `${w}x${h}`), [`${w}x${h}`, rect]].slice(-12)));
const forget = (w, h) => write(Object.fromEntries(Object.entries(all()).filter(([k]) => k !== `${w}x${h}`)));
