// The game read while it is on screen, through OBS (1.9.5). A few pictures a second are asked of OBS, read, and dropped: no picture is
// ever kept. While a match is being played nothing is said, shown or sent, on this PC or on the phone: the reading is only put aside, and
// becomes the match's film once SplatNet has the match. A replay, or somebody else's match, is followed as it plays.
import type { Repo, Seat } from "../db/repo.ts";
import type { MatchRow, Rule } from "../types.ts";
import type { Known, Match as Guess } from "./recognise.ts";
import { recognise } from "./recognise.ts";
import { type Place, readBmp } from "./pixels.ts";
import type { Pic } from "./pic.ts";
import { locate, sampler } from "../ui/js/vision/locate.js";
import { Field } from "../ui/js/vision/field.js";
import { fitted } from "../ui/js/vision/under.js";
import type { STRIP } from "../ui/js/vision/hud.js";
import { blame, type Causes } from "../ui/js/vision/cause.js";
import { finish } from "../ui/js/vision/track.js";
import { whoseEyes } from "../ui/js/vision/eyes.js";
import { Pace } from "../ui/js/vision/pace.js";
import { gunOf, likeEach } from "../ui/js/vision/icons.js";
import { lengthOf, settle } from "../ui/js/vision/settle.js";
import { deaths, type Film } from "../ui/js/vision/facts.js";
import type { Cards } from "../ui/js/vision/names.js";
import { Watcher, WHOLE } from "../ui/js/vision/watcher.js";
import { NAME, StageName } from "../ui/js/vision/stage_name.js";
import type { Moment } from "../ui/js/vision/instant.js";
import { H, W } from "../ui/js/vision/above.js";

export type LivePrefs = { on: boolean; source: string | null; clips: "none" | "kills" | "deaths" | "both"; /** "three against four", while watching only */ voice: boolean };
const KEY = "live";
export function readLive(repo: Repo): LivePrefs {
  let v: Partial<LivePrefs> = {};
  try {
    v = JSON.parse(repo.getMeta(KEY) ?? "{}") ?? {};
  } catch { /* unreadable: as new */ }
  return cleanLive(v);
}
export const cleanLive = (v: Partial<Record<keyof LivePrefs, unknown>>, cur?: LivePrefs): LivePrefs => ({
  on: typeof v.on === "boolean" ? v.on : cur?.on ?? false,
  source: v.source === null ? null : typeof v.source === "string" && v.source ? v.source.slice(0, 200) : cur?.source ?? null,
  clips: ["none", "kills", "deaths", "both"].includes(v.clips as string) ? v.clips as LivePrefs["clips"] : cur?.clips ?? "none",
  voice: typeof v.voice === "boolean" ? v.voice : cur?.voice ?? false,
});
export const saveLive = (repo: Repo, p: LivePrefs) => repo.setMeta(KEY, JSON.stringify(p));

/** Between two looks: nothing on screen, nothing for long, a match; while a set is commented, the next match may start at any moment. */
const IDLE_MS = 2500, ASLEEP_MS = 6000, PLAY_MS = 230, NEXT_MS = 400, CAST_MS = 600, LONG_S = 900;
/** A match being watched is looked at more often (1.9.7): what happens is told at once. Never without a rest as long as the look itself. */
const WATCH_MS = 90;
/** Between two looks at which weapons these are, until the eight are known, then after. */
const GUESS_S = 1.2, SURE_S = 4;
/** A page that has not asked for this long is closed. */
const ASKED_S = 5;
/** No source gives a picture any more, once this long has passed. */
const DARK_S = 12;
/** A match that stays that long is no glimpse; one that has been away for that long may be over, and the next map announced. */
const GOING_S = 6, NEXT_S = 3;
/** The banners before a match are there for four seconds (1.9.8): looked at more often once they are, and what they said is shown until the match is there, never longer than this. */
const LINES_S = 6, COMING_S = 60;
/** Without the strip for this long, the picture has left the match. */
const LEFT_S = 8, GONE_S = 2.5;
/** While somebody plays, nothing takes the place of the match on the picture but the map, never for this long. */
const ALONE_S = 12, AWAY_S = 45;
/** Nobody goes from a replay to a match of their own faster than this: what comes sooner is another replay (1.9.7). */
const REPLAYS_S = 40;
/** How many of the latest moments are told; films put aside, how long, and how far SplatNet's hour may be from this PC's. */
const MOMENTS = 12, ASIDE = 12, ASIDE_MS = 3 * 3600_000, HOUR_S = 100;
/** Sources that can only be something being watched: a file, a page, a window, a screen. The game itself comes through a capture card (1.9.7). */
const VIDEO = /ffmpeg|vlc|browser|window|monitor|display|screen_capture|game_capture|xcomposite|pipewire|ndi/i;
/** The game may take only a part of these (1.9.8): a page, a window, a whole scene. A capture card shows it whole. */
const loose = (kind: string) => VIDEO.test(kind) || kind === "scene" || kind === "";
const FULL: Place = { x: 0, y: 0, w: 1 };
/** The search for the game: how many pictures, how far apart, in seconds; without a clock for how long it starts, once it was found or not; then how long before the next one, further apart each time. */
const SHOTS = 4, SHOTS_S = 0.42, MOVED_S = 14, NOWHERE_S = 1.5, AGAIN_S = [4, 8, 15, 30, 60];
/** The picture it starts from; how wide the pictures asked of OBS are, at least and at most. */
const SMALL = { w: 640, h: 360 }, WIDTH = 1280, WIDEST = 1600;
/** Between two looks at what moves in a window, in seconds, for so many pictures and then. */
const MOVES_S = 0.4, MOVES_N = 40, MOVES_LATER_S = 2;
type Bmp = NonNullable<ReturnType<typeof readBmp>>;
/** The whole window in small, in the smallest 16:9 picture that holds it. */
function inSmall(px: Uint8ClampedArray, { w, h }: { w: number; h: number }): Uint8ClampedArray {
  const small = new Uint8ClampedArray(SMALL.w * SMALL.h * 4), k = Math.max(w, (h * 16) / 9) / SMALL.w, n = Math.max(1, Math.round(k));
  for (let y = 0, q = 0; y < SMALL.h; y++) for (let x = 0; x < SMALL.w; x++, q += 4) {
    // The middle colour of what one point of the small picture stands for.
    const x0 = Math.floor(x * k), y0 = Math.floor(y * k);
    small[q + 3] = 255;
    if (x0 + n > w || y0 + n > h) continue;
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) sum += px[((y0 + j) * w + x0 + i) * 4 + c];
      small[q + c] = sum / (n * n);
    }
  }
  return small;
}
/** Between two clips, and how long after the moment OBS is asked for it. */
const CLIP_GAP = 7, AFTER_KILL = 2, AFTER_DEATH = 2.6;
/** A balance is said once it has held for this long, and not more often than this. */
const HELD = 0.5, SAY_GAP = 3;
/** Between two looks at the stage seen from above. */
const WIDE_S = 0.8;

export type Source = { name: string; kind: string };
type Span = [number, number];
export type Raw = {
  zero: number; from: number; to: number; top: number; down: Span[][]; ready: Span[][]; counts: (Span[] | null)[]; hold: Span[][]; blind: Span[]; ink: (number[] | null)[]; kind: string | null;
  /** The bubbles that say who did it, in seconds from the clock's 0:00. */
  causes?: ReturnType<Causes["all"]>;
  line?: Span[]; carry?: [number, number, number][]; charge?: Span[][] | null;
  art: ({ n: number; px: Uint8ClampedArray } | null)[]; eyes?: { gauge: Span[]; ready: Span[]; kills: number[] };
};
type Row = { t: number; dead: number[]; n: number[] };
type Cur = { gauges?: ({ n: number; t: number; ok: boolean } | null)[]; zero: number; top: number; rows: Row[]; running: boolean; inks: ([number, number, number] | null)[] | null };
/** A match that has just ended on the picture (1.9.6), played or commented; `words`: those of the bars, for the names. */
export type Over = { raw: Raw; turf: boolean; cards: Cards; words: { t: number; line: Float32Array | null }[]; commented: boolean; endedAt: number; /** its end was seen: the time was up, or a counter at zero */ whole: boolean; /** the match of the history it is, when it is one */ key: string | null };
export type Aside = { raw: Raw; zeroAt: number; clips: { path: string; at: number }[] };
export type Deps = {
  /** One picture of a source as a BMP that wide, in its own shape; null when OBS does not give it. */
  shot: (source: string, width: number) => Promise<Uint8Array | null>;
  sources: () => Promise<Source[]>;
  linked: () => boolean;
  prefs: () => LivePrefs;
  /** The matches of the history, and the weapons' pictures made ready. */
  known: () => Known[];
  film: (key: string) => Film | null;
  art: () => Promise<Map<string, Float32Array>>;
  /** A match has just ended on screen. */
  onEnd?: (a: Aside) => void;
  /** A replay of the history has ended, watched from its start or nearly. */
  onWatched?: (key: string, raw: Raw) => void;
  /** While watching: how many are left on each side, when it changes and somebody is down. */
  onBalance?: (us: number, them: number) => void;
  /** Whoever is at this PC comments the match instead of playing it (1.9.6): it is followed as it plays. */
  casting?: () => boolean;
  /** The whole stage may be on the picture, seen from above: 640 x 360, before the start or behind the result. */
  onWide?: (px: Uint8ClampedArray, when: "start" | "end") => void;
  /** The names of the maps, to read the one the game writes before a match (1.9.7), and what was read. */
  names?: () => Promise<ConstructorParameters<typeof StageName>[0]>;
  onNamed?: (no: number) => void;
  /** How the name of the next match's mode is written, between its banners (1.9.8). */
  onMode?: (look: string) => void;
  /** Another match is on the picture; `start`: seen from its first second. */
  onBegin?: (start: boolean) => void;
  /** It has been there for a few seconds: no glimpse of something else (1.9.8). */
  onGoing?: () => void;
  /** A match has ended: played, commented or watched. */
  onOver?: (m: Over) => void;
  /** What the judges showed after that match: which four of the picture won, 0 for the places 0 to 3; null when they are as good as equal (1.9.7). */
  onJudged?: (raw: Raw, won: 0 | 1 | null, share: number) => void;
  /** The same for a match watched that was already kept, by its key. */
  onSettled?: (key: string, won: 0 | 1) => void;
  /** Asks OBS for the last seconds; the path of the file, or null. */
  saveClip?: () => Promise<string | null>;
  now?: () => number;
  wall?: () => number;
  log?: (text: string, e?: unknown) => void;
};

export type LiveState =
  | { mode: "off" | "no_obs" | "no_picture" | "idle" | "play" }
  | { mode: "watch"; t: number; still: boolean; key: string | null; guesses: Guess[]; /** seen before: the video was wound back */ again: boolean; /** the picture shows something else for now: the map, the people who comment */ away: boolean; places: { down: boolean; ready: boolean; /** how far the special is, when the picture says it */ charge: number | null }[]; /** which place carries the objective, where it is, and which side has it */ bear: number | null; at: number | null; hold: boolean[]; /** what has just happened, the latest last */ moments: Moment[]; counts: (number | null)[]; weapons: (string | null)[]; turf: boolean };

export class Live {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private busy = false;
  /** When a page last asked what is on the picture: the next match is looked for more often while one does (1.9.7). */
  private asked = -1e9;
  /** How long OBS took to give the last picture, in seconds. */
  private spent = 0;
  private stopped = true;
  private found: Source | null = null;
  private list: Source[] = [];
  private turn = 0;
  private lastSeen = -1e9;
  private lastTry = -1e9;
  private lastPicture = -1e9;
  /** The match on the picture (1.9.7): its own clock leads, so a pause, a video wound back or a stream that loads change nothing. */
  private w = this.fresh();
  private wideAt = -1e9;
  private pace = new Pace();
  /** The match whose start was told. */
  private begun: unknown = null;
  private begunAt: number | null = null;
  /** A replay: known from the clock, from the source, or because the player says so. */
  private watching = false;
  private said = false;
  /** Until when what comes is another replay, once one was watched. */
  private replays = -1e9;
  private key: string | null = null;
  /** Where the clock starts: three minutes or five. Unknown when the picture came in the middle. */
  private L: number | null = null;
  private guesses: Guess[] = [];
  private weapons: (string | null)[] = Array(8).fill(null);
  private guessAt = -1e9;
  private sheetAt = -1e9;
  private wantClip: { kind: "kill" | "death"; at: number }[] = [];
  private lastClip = -1e9;
  private kills = 0;
  private downs = 0;
  private clips: { path: string; at: number }[] = [];
  private said1: { v: string; since: number; at: number; told: string } = { v: "", since: 0, at: -1e9, told: "" };
  private shown: { t: number; view: LiveState } | null = null;
  /** The last match watched to its end, which the player may want to keep. */
  last: { raw: Raw; weapons: (string | null)[]; like: Record<string, number>[] | null; turf: boolean; /** who won, as the judges showed it (1.9.7) */ won?: 0 | 1 | null } | null = null;
  /** The one the player has just kept: the judges may come after that. */
  taken: { raw: Raw; key: string } | null = null;
  readonly aside: Aside[] = [];
  mode: LiveState["mode"] = "off";

  /** Where the game is in each source, by its name and its shape (1.9.8); none for one that shows nothing else. */
  private places = new Map<string, Place>();
  /** Sources whose game was looked for since SPLATS started: even where it seems to fill them, a dot or two too far hides a counter. */
  private checked = new Set<string>();
  private shots: { t: number; small: Uint8ClampedArray; strip: ReturnType<typeof sampler>; of: string }[] = [];
  private sought = { of: "", tries: 0, next: -1e9 };
  /** Where the video of a window is, by what moves in it, while no clock was read there. */
  private video = { of: "", at: -9, field: new Field(SMALL.w, SMALL.h), place: null as Place | null };
  /** The search that goes on, for the tests. */
  searching: Promise<void> | null = null;

  constructor(private d: Deps) {}
  private now = () => (this.d.now ?? (() => performance.now() / 1000))();
  private wall = () => (this.d.wall ?? Date.now)();
  private fresh(): Watcher {
    const w: Watcher = new Watcher({ onMatch: (raw) => this.ended(w, raw), onBetter: (raw) => this.ended(w, raw, true), onSame: (raw) => this.ended(w, raw, true), onJudged: (v, raw) => (this.heard(raw as Raw, v.won), this.d.onJudged?.(raw as Raw, v.won, v.share)) });
    return w;
  }

  start() {
    if (!this.stopped) return;
    this.stopped = false;
    this.next(0);
  }
  stop() {
    this.stopped = true;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.mode = "off";
    this.clear();
  }
  private next(ms: number) {
    if (this.stopped) return;
    this.timer = setTimeout(() => this.look().catch((e) => this.d.log?.("live reading failed", e)).finally(() => this.next(this.wait())), ms);
    Deno.unrefTimer(this.timer);
  }
  private wait() {
    const quiet = this.now() - this.lastSeen;
    if (this.mode === "play") return PLAY_MS;
    if (this.mode === "watch") return Math.min(PLAY_MS, Math.max(WATCH_MS, this.spent * 1000));
    if (this.shots.length) return NEXT_MS;
    if (this.mode === "no_obs") return NEXT_MS * 2;
    if (this.w.lineup && this.now() - this.w.lineup.at < LINES_S) return NEXT_MS;
    if (this.found && this.d.casting?.()) return CAST_MS;
    // Looking for the source that has the game: one after the other, then a rest.
    if (!this.found && this.list.length > 1 && this.turn % this.list.length) return NEXT_MS;
    if (this.now() - this.asked < ASKED_S) return CAST_MS;
    return quiet > LONG_S ? ASLEEP_MS : IDLE_MS;
  }
  private clear() {
    this.w = this.fresh();
    this.begun = null;
    this.pace.clear();
    this.watching = this.said = false;
    this.replays = -1e9;
    this.forget();
  }
  /** Another match on the picture, or none: what was known of the last one is not its own. */
  private forget() {
    this.key = this.L = this.place = null;
    this.guesses = [];
    this.weapons = Array(8).fill(null);
    this.guessAt = this.sheetAt = -1e9;
    this.kills = this.downs = 0;
    this.wantClip = [];
    this.clips = [];
    this.shown = null;
  }
  private get cur() {
    return this.w.cur as Cur | null;
  }
  /** What the last source is; how the last name of a mode was written. */
  private kind = "";
  private moded: string | null = null;
  /** Who plays the match that comes, as its banners have said (1.9.8): one that is watched or commented, never one the player is about to play. */
  coming(): { tags: (Pic | null)[]; look: string | null } | null {
    const l = this.w.lineup;
    return l && !this.cur && this.now() - l.at < COMING_S && (this.d.casting?.() || VIDEO.test(this.kind)) ? { tags: l.pics, look: l.mode } : null;
  }
  /** The match on the picture, to tell one from the next. */
  get match(): unknown {
    return this.w.cur;
  }

  /** The player says this is a replay: true for those that follow it closely as well. */
  say() {
    if (this.mode !== "play") return false;
    this.said = this.watching = true;
    this.mode = "watch";
    return true;
  }
  /** The match of the history this replay is, when several are possible. */
  choose(key: string) {
    const m = this.mode === "watch" && this.d.known().find((x) => x.key === key);
    if (!m) return;
    this.key = key;
    this.L = lengthOf(m.rule);
  }

  /** One look: which source, what it shows, what becomes of it. */
  async look(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const p = this.d.prefs();
      if (!p.on) return void (this.mode = "off");
      if (!this.d.linked()) return void (this.mode = "no_obs");
      const src = await this.source(p.source);
      if (!src) return void (this.mode = "no_picture");
      const a = this.now(), bytes = await this.d.shot(src.name, this.widthFor(src.name)).catch(() => null), t = (a + this.now()) / 2, bmp = bytes && readBmp(bytes);
      this.spent = Math.max(0, this.now() - a);
      if (!bmp) {
        if (this.found?.name === src.name) this.found = null;
        if (!this.cur) this.mode = t - this.lastPicture > DARK_S ? "no_picture" : "idle";
        return;
      }
      this.lastPicture = t;
      const of = `${src.name}|${(bmp.w / bmp.h).toFixed(3)}`, r = this.places.get(of), place = r ?? this.onVideo(t, src, of, bmp) ?? (bmp.w * 9 === bmp.h * 16 ? null : FULL);
      this.read(t, src, place ? (x) => bmp.part(x, place) : bmp.crop);
      this.settle(of, place ?? FULL);
      this.seek(t, src, of, bmp, r ?? null);
      this.shoot(t, p.clips);
    } finally {
      this.busy = false;
    }
  }

  /** A game that is small in its source is asked larger. */
  private widthFor(name: string) {
    const r = [...this.places].findLast(([k]) => k.startsWith(`${name}|`))?.[1];
    return r && r.w < 0.93 ? Math.min(WIDEST, Math.round(WIDTH / r.w / 16) * 16) : WIDTH;
  }
  /** The line under the clock tells the game's place better than anything else. */
  private settle(of: string, r: Place) {
    const m = this.w.cur as (Cur & { fit?: Parameters<typeof fitted>[1]; under?: unknown }) | null;
    if (!m?.fit) return;
    const better = fitted(r, m.fit);
    m.fit = null;
    if (!better) return;
    this.places.set(of, better);
    m.under = null;
  }
  /** No clock where the game should be: it is looked for in the whole picture, like in the window of a stream (1.9.8). */
  private seek(t: number, src: Source, of: string, bmp: Bmp, r: Place | null) {
    if (!loose(src.kind) || this.searching) return;
    if (this.sought.of !== of) this.sought = { of, tries: 0, next: t };
    const seen = this.w.sec !== null, away = t - this.lastSeen;
    const due = seen ? !r && !this.checked.has(of) : t >= this.sought.next && away > (r ? MOVED_S : NOWHERE_S);
    if (!due) return void (this.shots = []);
    if (this.shots.length && (this.shots[0].of !== of || t - this.shots.at(-1)!.t > 3)) this.shots = [];
    if (t - (this.shots.at(-1)?.t ?? -9) < SHOTS_S) return;
    const V = Math.max(bmp.w, (bmp.h * 16) / 9), px = bmp.whole();
    this.shots.push({ t, small: inSmall(px, bmp), strip: sampler(px, bmp.w, bmp.h, V), of });
    if (this.shots.length < SHOTS) return;
    const frames = this.shots.splice(0), before = this.w;
    this.searching = locate(frames, SMALL.w, SMALL.h, { first: r ?? (this.video.of === of ? this.video.place : null) ?? (seen ? FULL : null), live: true, rest: () => new Promise((ok) => setTimeout(ok, 0)) }).then((hit) => {
      if (!hit) return;
      this.checked.add(of);
      this.sought.tries = 0;
      const { x, y, w } = hit.rect, whole = Math.abs(x) + Math.abs(y) + Math.abs(w - 1) < 0.001 && bmp.w * 9 === bmp.h * 16;
      if (whole) this.places.delete(of);
      else this.places.set(of, hit.rect);
      // What was read at the wrong place says nothing.
      if (!seen && this.w === before && !this.w.cur) {
        const { lineup } = this.w;
        this.w = this.fresh();
        // Eight banners are not read by chance: those of the match that begins.
        this.w.lineup = lineup;
      }
    }).catch((e) => this.d.log?.("the game was not looked for in the picture", e)).finally(() => {
      this.sought.next = this.now() + AGAIN_S[Math.min(this.sought.tries++, AGAIN_S.length - 1)];
      this.searching = null;
    });
  }

  /** In a window never seen before, the game is where the video is until a clock says better (1.9.8): the banners come seconds before the first one. */
  private onVideo(t: number, src: Source, of: string, bmp: Bmp): Place | null {
    if (!loose(src.kind) || this.checked.has(of)) return null;
    if (this.video.of !== of) this.video = { of, at: -9, field: new Field(SMALL.w, SMALL.h), place: null };
    const v = this.video;
    if (this.w.sec === null && t - v.at >= (v.field.n < MOVES_N ? MOVES_S : MOVES_LATER_S)) {
      v.at = t;
      v.field.add(inSmall(bmp.whole(), bmp));
      v.place = v.field.place() ?? v.place;
    }
    return v.place;
  }

  /** The source chosen, the one that showed the game last, or the next one to try. */
  private async source(chosen: string | null): Promise<Source | null> {
    const t = this.now();
    if (!this.list.length || t - this.lastTry > 60) {
      this.lastTry = t;
      this.list = await this.d.sources().catch(() => []);
    }
    if (chosen) return this.list.find((s) => s.name === chosen) ?? { name: chosen, kind: "" };
    // Still there as long as it showed the game in the last ten minutes.
    if (this.found && t - this.lastSeen < 600) return this.found;
    return this.list.length ? this.list[this.turn++ % this.list.length] : null;
  }

  private read(t: number, src: Source, crop: (a: typeof STRIP) => Uint8ClampedArray) {
    const w = this.w, had = w.cur, casting = !!this.d.casting?.();
    this.kind = src.kind;
    w.left = this.watching ? AWAY_S : ALONE_S;
    const there = w.look(t, crop), cur = this.cur;
    if (there) {
      this.lastSeen = t;
      this.found = src;
    }
    const mode = w.lineup?.mode ?? null;
    if (mode && mode !== this.moded) this.d.onMode?.(mode);
    this.moded = mode;
    // The clock does what it never does in a match: somebody is watching a replay.
    const odd = this.pace.add(t, w.sec);
    if (odd || VIDEO.test(src.kind) || casting) this.watching = true;
    if (this.watching && cur) this.replays = t + REPLAYS_S;
    if (had && cur !== had) this.forget();
    if (cur?.running && this.begun !== cur) {
      this.begun = cur;
      this.begunAt = t;
      this.d.onBegin?.([300, 299, 180, 179].includes(cur.top));
    }
    if (cur && there && this.begunAt !== null && t - this.begunAt > GOING_S) {
      this.begunAt = null;
      this.d.onGoing?.();
    }
    const when = w.wide(t);
    if (when) this.wide(t, when, crop);
    this.title(t, there, crop);
    if (!cur) {
      // Whatever comes next starts as a match, unless it follows a replay too closely to be one.
      if (t - this.lastSeen > LEFT_S) {
        this.pace.clear();
        if (t > this.replays) this.watching = this.said = false;
      }
      this.mode = "idle";
      return;
    }
    if (cur.top > 180) this.L = 300;
    this.mode = this.watching ? "watch" : "play";
    if (this.mode === "play") return;
    if (!w.still(t)) this.balance(t);
    if (t - this.guessAt > (this.weapons.every(Boolean) ? SURE_S : GUESS_S)) {
      this.guessAt = t;
      this.guess().catch((e) => this.d.log?.("recognising failed", e));
    }
  }
  private name: StageName | null = null;
  /** The name of the next map, while no match is on; once it is written, the match that had left the picture will not come back (1.9.8). */
  private title(t: number, there: boolean, crop: (a: typeof STRIP) => Uint8ClampedArray) {
    if (there || (this.cur && t - this.lastSeen < NEXT_S) || !this.d.onNamed || !this.d.names) return void (this.name?.n && this.name.clear());
    if (!this.name) {
      const name = this.name = new StageName([]);
      this.d.names().then((l) => (name.names = l), (e) => this.d.log?.("the names of the maps were not read", e));
    }
    const was = this.name.no, px = crop(NAME), no = px && this.name.see(px);
    if (no === null || no === undefined || no === was) return;
    if (this.cur) this.w.close();
    this.d.onNamed(no);
  }
  private wide(t: number, when: "start" | "end", crop: (a: typeof STRIP) => Uint8ClampedArray) {
    if (!this.d.onWide || t - this.wideAt < WIDE_S) return;
    this.wideAt = t;
    const px = crop(WHOLE), out = new Uint8ClampedArray(W * H * 4);
    if (!px) return;
    for (let y = 0, q = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 4; c++, q++) {
      const p = (y * 2 * WHOLE.w + x * 2) * 4 + c, r = p + WHOLE.w * 4;
      out[q] = (px[p] + px[p + 4] + px[r] + px[r + 4]) / 4;
    }
    this.d.onWide(out, when);
  }

  private balance(t: number) {
    const dead = this.w.instant!.down, us = 4 - dead.slice(0, 4).filter(Boolean).length, them = 4 - dead.slice(4).filter(Boolean).length, v = `${us}|${them}`, b = this.said1;
    if (v !== b.v) return void (this.said1 = { ...b, v, since: t });
    if (us === them) return void (b.told = v);
    if (v === b.told || t - b.since < HELD || t - b.at < SAY_GAP) return;
    b.told = v;
    b.at = t;
    this.d.onBalance?.(us, them);
  }

  /** Which match of the history it is, from the eight weapons, then from who went down when. */
  private async guess() {
    const cur = this.cur;
    if (!cur || this.key || cur.rows.length < 6) return;
    const raw = finish(cur) as Raw, like = await this.likes(raw);
    if (this.cur !== cur) return;
    this.weapons = like.map((l, k) => gunOf(l) ?? this.weapons[k]);
    if (like.filter(Boolean).length < 5) return;
    const known = this.d.known(), r = recognise({ like, turf: this.L === 300 ? false : null }, known, 400), near = r.found.filter((x) => x.score > 0.7);
    this.guesses = near.slice(0, 5);
    // The same eight several times in a row: who went down, and when, says which one it is, for those already read.
    const told = r.sure ? r.found[0].key : near.map((g) => {
      const film = this.d.film(g.key), rule = known.find((m) => m.key === g.key)!.rule;
      return { key: g.key, v: film ? alike(raw, film, lengthOf(rule)) : 0 };
    }).sort((a, b) => b.v - a.v).find((x, _, l) => x.v >= 0.7 && x.v - (l[1]?.v ?? 0) >= 0.2)?.key;
    if (told) this.choose(told);
  }
  async likes(raw: Raw): Promise<(Record<string, number> | null)[]> {
    const art = await this.d.art(), out: (Record<string, number> | null)[] = [];
    for (let k = 0; k < 8; k++) {
      const a = raw.art[k], ink = raw.ink[k < 4 ? 0 : 1];
      out.push(a && ink ? likeEach(a.px, ink, art) : null);
      // One icon after the other: the pages are answered in between.
      await new Promise((r) => setTimeout(r, 0));
    }
    return out;
  }

  // ---------------------------------------------------------------- moments kept through OBS's own replay buffer

  /** The player's own splats and falls, a couple of seconds after them: what OBS has just seen is saved, and put aside with the match. */
  private shoot(t: number, what: LivePrefs["clips"]) {
    const cur = this.cur;
    if (!cur || this.watching || what === "none" || !this.d.saveClip) return;
    const kills = this.w.eyes!.feed.kills.length;
    if (kills > this.kills && what !== "deaths") this.wantClip.push({ kind: "kill", at: t + AFTER_KILL });
    this.kills = kills;
    if (what !== "kills") {
      const me = this.own(t), n = me === null ? 0 : cur.rows.filter((r, i, l) => r.dead[me] > 0.45 && (!i || l[i - 1].dead[me] <= 0.45)).length;
      if (me !== null && n > this.downs && this.downs >= 0 && cur.rows.at(-1)!.dead[me] > 0.45) this.wantClip.push({ kind: "death", at: t + AFTER_DEATH });
      this.downs = n;
    }
    const due = this.wantClip.filter((w) => w.at <= t);
    if (!due.length) return;
    this.wantClip = this.wantClip.filter((w) => w.at > t);
    if (t - this.lastClip < CLIP_GAP) return;
    this.lastClip = t;
    const mine = this.clips;
    this.d.saveClip().then((path) => path && mine.push({ path, at: t })).catch((e) => this.d.log?.("OBS did not save the moment", e));
  }
  /** The player's place, once the gauge has told it. */
  private own(t: number): number | null {
    const cur = this.cur!;
    if (t - this.sheetAt > 6) {
      const raw = finish(cur) as Raw, e = this.w.eyes!.between(raw.zero, raw.from, raw.to);
      this.place = whoseEyes({ ready: raw.ready, down: raw.down } as Pick<Film, "ready" | "down">, e, [[raw.from, raw.to]]);
      this.sheetAt = t;
    }
    return this.place !== null && this.place < 4 ? this.place : null;
  }
  private place: number | null = null;

  // ---------------------------------------------------------------- once a match is over

  /** `again`: it was seen before, or a part of it was wound back. */
  private ended(w: Watcher, got: ReturnType<Watcher["with"]>, again = false) {
    const raw = got as Raw & { cards: Cards; words: Over["words"]; whole: boolean }, turf = raw.kind === null && raw.top <= 180, key = this.key, weapons = this.weapons, watched = this.watching, clips = this.clips;
    // On this PC's clock: the last picture says how far the match's own one is.
    const zeroAt = this.wall() - (this.now() - w.flow.wall + w.flow.t - raw.zero) * 1000;
    if (raw.to - raw.from <= 25) return;
    this.d.onOver?.({ raw, turf, cards: raw.cards, words: raw.words, commented: watched, endedAt: this.wall() - (this.now() - w.lastSeen) * 1000, whole: raw.whole, key: watched ? key : null });
    if (!watched) {
      const a = { raw, zeroAt, clips };
      this.aside.push(a);
      while (this.aside.length > ASIDE || (this.aside[0] && this.wall() - this.aside[0].zeroAt > ASIDE_MS)) this.aside.shift();
      return this.d.onEnd?.(a);
    }
    if (again) return;
    if (key) return this.d.onWatched?.(key, raw);
    this.last = { raw, weapons, like: null, turf };
    this.likes(raw).then((like) => this.last?.raw === raw && (this.last = { ...this.last, like: like as Record<string, number>[], weapons: like.map((l) => gunOf(l)) })).catch(() => {});
  }

  /** The judges have shown who won that match: 0 for the places 0 to 3. */
  heard(raw: Raw, won: 0 | 1 | null) {
    if (won === null) return;
    if (this.last?.raw === raw) this.last.won = won;
    else if (this.taken?.raw === raw) this.d.onSettled?.(this.taken.key, won);
  }

  /** The reading put aside for a match SplatNet has just given, taken out; null when nobody saw it. */
  take(m: Pick<MatchRow, "playedAt" | "durationSec"> & { rule: Rule }): Aside | null {
    const L = lengthOf(m.rule), start = Date.parse(m.playedAt), of = (a: Aside) => Math.abs(a.zeroAt - L * 1000 - start) / 1000;
    const l = this.aside.filter((a) => of(a) < HOUR_S && Math.abs(a.raw.to + L - m.durationSec) < 20).sort((a, b) => of(a) - of(b));
    if (!l[0]) return null;
    this.aside.splice(this.aside.indexOf(l[0]), 1);
    return l[0];
  }

  /** The match being watched or commented, as it is so far; null for one being played. */
  sofar(): { raw: Raw; turf: boolean; cards: Cards } | null {
    const cur = this.cur, raw = this.mode === "watch" ? this.w.sofar() : null;
    return cur && raw ? { raw: raw as Raw, turf: this.turf, cards: this.w.cards! } : null;
  }
  /** Three minutes at most on the clock, and no counter so far: joined on the way, a match of another mode shows its counters at once. */
  private get turf() {
    const cur = this.cur;
    return !!cur && this.L !== 300 && cur.top <= 180 && !cur.rows.some((r) => r.n.some((n) => n >= 0));
  }

  /** A page is open on what the picture shows. */
  ask() {
    this.asked = this.now();
  }
  /** What a page may know: nothing at all of a match being played. */
  view(): LiveState {
    const cur = this.cur, t = this.now();
    if (this.mode !== "watch" || !cur) return { mode: this.mode === "watch" ? "idle" : this.mode } as LiveState;
    if (this.shown && t - this.shown.t < 0.15) return this.shown.view;
    const w = this.w, L = this.L ?? (this.turf ? 180 : 300), at = w.time(t) ?? -L, now = w.now, on = w.instant!;
    const view: LiveState = {
      mode: "watch", t: Math.round(Math.max(0, at + L) * 10) / 10, still: w.still(t), again: w.again, away: t - this.lastSeen > GONE_S, key: this.key, guesses: this.guesses, bear: now?.bear ?? null, at: now?.at ?? null, hold: (now?.hold ?? [null, null]).map((x: boolean | null) => x === true),
      places: on.down.map((down, k) => ({ down, ready: on.ready[k], charge: charged(cur, k, now?.t) })), moments: on.upTo(at, MOMENTS).map((m) => ({ ...m, t: Math.round((m.t + L) * 10) / 10 })),
      counts: [0, 1].map((s) => (now && now.counts[s] >= 0 ? now.counts[s] : cur.rows.findLast((r) => r.n[s] >= 0)?.n[s] ?? null)), weapons: this.weapons, turf: L === 180,
    };
    this.shown = { t, view };
    return view;
  }
}
/** What the gauge above an icon said a moment ago. */
const charged = (cur: Cur, k: number, t: number | undefined) => {
  const g = cur.gauges?.[k];
  return g?.ok && t !== undefined && Math.abs(t - g.t) < 3 ? g.n : null;
};
/** How well the deaths seen so far are those of a film, over the part of the match that was seen: 0 to 1. */
export function alike(raw: Pick<Raw, "down" | "from" | "to">, film: Film, L: number): number {
  const seen = [0, 4].map((s) => raw.down.slice(s, s + 4).flat().map(([a]) => a + L).filter((t) => t > raw.from + L + 0.5)), all = deaths(film), a = raw.from + L + 0.5, b = raw.to + L - 0.5;
  const score = (turn: boolean) => {
    let hit = 0, n = 0;
    for (const side of [0, 1]) {
      const left = all.filter((d) => d.side === side && d.t >= a && d.t <= b).map((d) => d.t), mine = seen[turn ? 1 - side : side];
      n += Math.max(left.length, mine.length);
      for (const t of mine) {
        const k = left.findIndex((x) => Math.abs(x - t) < 1.6);
        if (k >= 0) {
          hit++;
          left.splice(k, 1);
        }
      }
    }
    return n >= 3 ? hit / n : 0;
  };
  return Math.max(score(false), score(true));
}
/** A reading put aside, as the film of the match SplatNet gave. `art`: the pictures of the weapons, to know who put the player down. */
export function filmOf(a: Aside, m: Pick<MatchRow, "durationSec"> & { rule: Rule }, seats: Seat[], like: (Record<string, number> | null)[], art?: Map<string, Float32Array>): Film | null {
  const players = seats.map((s) => ({ ord: s.ord, team: s.team === "mine" ? "us" : "them", deaths: s.deaths, kills: s.kills, isSelf: s.isSelf, weaponId: s.weaponId }));
  const film = settle(a.raw, { rule: m.rule, duration: m.durationSec, players }, (k: number, p: { weaponId: string }) => like[k]?.[p.weaponId] ?? null) as Film | null;
  if (!film || !art || !a.raw.causes?.length) return film;
  const by = blame(a.raw.causes.map((c) => ({ ...c, t: c.t + lengthOf(m.rule) })), film, (k) => art.get(seats.find((s) => s.ord === film.who[k])?.weaponId ?? ""));
  return by.length ? { ...film, by } : film;
}
