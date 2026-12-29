// The game read while it is on screen, through OBS (1.9.5). A few pictures a second are asked of OBS, read, and dropped: no picture is
// ever kept. While a match is being played nothing is said, shown or sent, on this PC or on the phone: the reading is only put aside, and
// becomes the match's film once SplatNet has the match. A replay, or somebody else's match, is followed as it plays.
import type { Repo, Seat } from "../db/repo.ts";
import type { MatchRow, Rule } from "../types.ts";
import type { Known, Match as Guess } from "./recognise.ts";
import { recognise } from "./recognise.ts";
import { readBmp } from "./pixels.ts";
import { readClock, STRIP } from "../ui/js/vision/hud.js";
import { RAIL } from "../ui/js/vision/rail.js";
import { GAUGE } from "../ui/js/vision/gauge.js";
import { FEED } from "../ui/js/vision/feed.js";
import { blame, CAUSE, Causes } from "../ui/js/vision/cause.js";
import { finish, Tracker } from "../ui/js/vision/track.js";
import { Eyes, whoseEyes } from "../ui/js/vision/eyes.js";
import { Pace } from "../ui/js/vision/pace.js";
import { likeness } from "../ui/js/vision/icons.js";
import { lengthOf, settle } from "../ui/js/vision/settle.js";
import { deaths, type Film } from "../ui/js/vision/facts.js";
import { Cards } from "../ui/js/vision/names.js";
import { WHOLE } from "../ui/js/vision/watcher.js";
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

/** Between two looks: nothing on screen, nothing for long, a match. */
const IDLE_MS = 2500, ASLEEP_MS = 6000, PLAY_MS = 230, NEXT_MS = 400, LONG_S = 900;
/** No source gives a picture any more, once this long has passed. */
const DARK_S = 12;
/** A clock surer than this is a clock; without it for this long, the picture has left the match. */
const SURE = 0.85, LEFT_S = 8, JUMP_S = 4;
/** Films put aside, how long, and how far SplatNet's hour may be from this PC's. */
const ASIDE = 12, ASIDE_MS = 3 * 3600_000, HOUR_S = 100;
/** Sources that can only be a video being watched. */
const VIDEO = /ffmpeg|vlc|browser/i;
/** Between two clips, and how long after the moment OBS is asked for it. */
const CLIP_GAP = 7, AFTER_KILL = 2, AFTER_DEATH = 2.6;
/** A balance is said once it has held for this long, and not more often than this. */
const HELD = 0.5, SAY_GAP = 3;
/** Between two looks at the opened map, and two at the stage seen from above; that one comes behind the result, from here to there after the end. */
const MAP_S = 0.35, WIDE_S = 0.8, WIDE_FROM = 3, WIDE_TO = 18;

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
type Cur = { zero: number; top: number; rows: Row[]; running: boolean; inks: ([number, number, number] | null)[] | null };
/** A match that has just ended on the picture (1.9.6), played or commented; `words`: those of the bars, for the names. */
export type Over = { raw: Raw; turf: boolean; cards: Cards; words: { t: number; line: Float32Array | null }[]; commented: boolean; endedAt: number };
export type Aside = { raw: Raw; zeroAt: number; clips: { path: string; at: number }[] };
export type Deps = {
  /** One picture of a source as a BMP of 1280 x 720; null when OBS does not give it. */
  shot: (source: string) => Promise<Uint8Array | null>;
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
  /** A match starts, seen from its first second. */
  onBegin?: () => void;
  /** A match has ended, played or commented; never a replay of the history. */
  onOver?: (m: Over) => void;
  /** Asks OBS for the last seconds; the path of the file, or null. */
  saveClip?: () => Promise<string | null>;
  now?: () => number;
  wall?: () => number;
  log?: (text: string, e?: unknown) => void;
};

export type LiveState =
  | { mode: "off" | "no_obs" | "no_picture" | "idle" | "play" }
  | { mode: "watch"; t: number; still: boolean; key: string | null; guesses: Guess[]; places: { down: boolean; ready: boolean }[]; counts: (number | null)[]; weapons: (string | null)[]; turf: boolean };

export class Live {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private busy = false;
  private stopped = true;
  private found: Source | null = null;
  private list: Source[] = [];
  private turn = 0;
  private lastSeen = -1e9;
  private lastTry = -1e9;
  private lastPicture = -1e9;
  private tracker = this.fresh();
  private eyes = new Eyes();
  private causes = new Causes();
  private cards = new Cards();
  private mapAt = -1e9;
  private wideAt = -1e9;
  private overAt = -1e9;
  private began = false;
  private pace = new Pace();
  /** A replay: known from the clock, from the source, or because the player says so. */
  private watching = false;
  private said = false;
  private key: string | null = null;
  /** Where the clock starts: three minutes or five. Unknown when the picture came in the middle. */
  private L: number | null = null;
  private guesses: Guess[] = [];
  private weapons: (string | null)[] = Array(8).fill(null);
  private guessAt = -1e9;
  private sheet: { at: number; ready: [number, number][][] } = { at: -1e9, ready: [] };
  private wantClip: { kind: "kill" | "death"; at: number }[] = [];
  private lastClip = -1e9;
  private kills = 0;
  private downs = 0;
  private clips: { path: string; at: number }[] = [];
  private said1: { v: string; since: number; at: number; told: string } = { v: "", since: 0, at: -1e9, told: "" };
  private shown: { t: number; view: LiveState } | null = null;
  /** The last match watched to its end, which the player may want to keep. */
  last: { raw: Raw; weapons: (string | null)[]; like: Record<string, number>[] | null; turf: boolean } | null = null;
  readonly aside: Aside[] = [];
  mode: LiveState["mode"] = "off";

  constructor(private d: Deps) {}
  private now = () => (this.d.now ?? (() => performance.now() / 1000))();
  private wall = () => (this.d.wall ?? Date.now)();
  private fresh() {
    return new Tracker({ onMatch: (film: Raw) => this.ended(film) });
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
    if (this.mode === "play" || this.mode === "watch") return PLAY_MS;
    if (this.mode === "no_obs") return NEXT_MS * 2;
    // Looking for the source that has the game: one after the other, then a rest.
    if (!this.found && this.list.length > 1 && this.turn % this.list.length) return NEXT_MS;
    return quiet > LONG_S ? ASLEEP_MS : IDLE_MS;
  }
  private clear() {
    this.tracker = this.fresh();
    this.eyes = new Eyes();
    this.causes = new Causes();
    this.cards = new Cards();
    this.began = false;
    this.pace.clear();
    this.watching = this.said = false;
    this.key = this.L = this.place = null;
    this.guesses = [];
    this.weapons = Array(8).fill(null);
    this.guessAt = this.sheet.at = -1e9;
    this.kills = this.downs = 0;
    this.wantClip = [];
    this.clips = [];
    this.shown = null;
  }
  private get cur() {
    return this.tracker.cur as Cur | null;
  }

  /** The player says this is a replay: true until the picture leaves the match. */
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
      const a = this.now(), bytes = await this.d.shot(src.name).catch(() => null), t = (a + this.now()) / 2, bmp = bytes && readBmp(bytes);
      if (!bmp) {
        if (this.found?.name === src.name) this.found = null;
        if (!this.cur) this.mode = t - this.lastPicture > DARK_S ? "no_picture" : "idle";
        return;
      }
      this.lastPicture = t;
      this.read(t, src, bmp.crop);
      this.shoot(t, p.clips);
    } finally {
      this.busy = false;
    }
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
    const strip = crop(STRIP), clock = readClock(strip), replay = this.pace.add(t, clock && clock.sure > SURE ? clock.sec : null), now = this.tracker.add(t, strip, crop(RAIL));
    if (now) {
      this.eyes.add(t, crop(GAUGE), crop(FEED));
      if (now.down.some((d: boolean, k: number) => d && k > 3 === now.turned)) this.causes.add(t, crop(CAUSE));
      this.lastSeen = t;
      this.found = src;
      if (replay || VIDEO.test(src.kind) || this.d.casting?.()) this.watching = true;
    } else if (this.cur?.running && t - this.mapAt > MAP_S) {
      // The strip has gone: the map may be open, with the names on it.
      this.mapAt = t;
      this.cards.add(crop(WHOLE), this.cur.inks);
    }
    this.around(t, clock && clock.sure > SURE ? clock.sec : null, crop);
    if (!this.cur) {
      if ((this.mode === "play" || this.mode === "watch") && t - this.lastSeen > LEFT_S) this.clear();
      this.mode = "idle";
      return;
    }
    if (this.cur.top > 180) this.L = 300;
    this.mode = this.watching ? "watch" : "play";
    if (this.mode === "watch" && !this.pace.still(t)) this.balance(t);
    if (this.mode === "watch" && t - this.guessAt > 4) {
      this.guessAt = t;
      this.guess().catch((e) => this.d.log?.("recognising failed", e));
    }
  }

  /** What comes before a match and after it: its first second, and the stage seen from above. */
  private around(t: number, sec: number | null, crop: (a: typeof STRIP) => Uint8ClampedArray) {
    const cur = this.cur, top = sec === 300 || sec === 180;
    if (cur?.running && !this.began) {
      this.began = true;
      if (cur.top === 300 || cur.top === 180 || cur.top === 299 || cur.top === 179) this.d.onBegin?.();
    }
    const when = top && !cur?.running ? "start" : sec === null && t - this.overAt > WIDE_FROM && t - this.overAt < WIDE_TO ? "end" : null;
    if (!when || !this.d.onWide || t - this.wideAt < WIDE_S) return;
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
    const dead = this.cur!.rows.at(-1)!.dead.map((d) => d > 0.45), us = 4 - dead.slice(0, 4).filter(Boolean).length, them = 4 - dead.slice(4).filter(Boolean).length, v = `${us}|${them}`, b = this.said1;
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
    if (!cur || this.key || cur.rows.length < 20) return;
    const raw = finish(cur) as Raw, like = await this.likes(raw);
    this.weapons = like.map((l) => best(l));
    // A match being commented is nobody's history yet.
    if (like.filter(Boolean).length < 5 || this.d.casting?.()) return;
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
    const art = await this.d.art();
    return raw.art.map((a: Raw["art"][number], k: number) => {
      const ink = raw.ink[k < 4 ? 0 : 1];
      return a && ink ? Object.fromEntries([...art].map(([id, pic]) => [id, likeness(a.px, ink, pic)])) : null;
    });
  }

  // ---------------------------------------------------------------- moments kept through OBS's own replay buffer

  /** The player's own splats and falls, a couple of seconds after them: what OBS has just seen is saved, and put aside with the match. */
  private shoot(t: number, what: LivePrefs["clips"]) {
    const cur = this.cur;
    if (!cur || this.watching || what === "none" || !this.d.saveClip) return;
    const kills = this.eyes.feed.kills.length;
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
    if (t - this.sheet.at > 6) {
      const raw = finish(cur) as Raw, e = this.eyes.between(raw.zero, raw.from, raw.to);
      this.place = whoseEyes({ ready: raw.ready, down: raw.down } as Pick<Film, "ready" | "down">, e, [[raw.from, raw.to]]);
      this.sheet.at = t;
    }
    return this.place !== null && this.place < 4 ? this.place : null;
  }
  private place: number | null = null;

  // ---------------------------------------------------------------- once a match is over

  private ended(film: Raw) {
    const eyes = this.eyes.between(film.zero, film.from, film.to), causes = this.causes.all().map((c) => ({ ...c, t: c.t - film.zero })), raw: Raw = { ...film, eyes, causes }, watched = this.watching;
    // Still on the picture: the clock has jumped, and it is the same replay.
    const jump = this.now() - this.lastSeen < JUMP_S, words = this.eyes.words(film.zero, film.from, film.to), cards = this.cards;
    this.eyes = new Eyes();
    this.causes = new Causes();
    this.cards = new Cards();
    this.began = false;
    this.kills = this.downs = 0;
    this.place = null;
    if (jump) return;
    this.overAt = this.lastSeen;
    // Joined after its second minute, a match still shows by its counters that it is not a Turf War.
    if (!(watched && this.key) && film.to - film.from > 25) this.d.onOver?.({ raw, turf: film.kind === null && film.top <= 180, cards, words, commented: !!this.d.casting?.(), endedAt: this.wall() - (this.now() - film.zero - film.to) * 1000 });
    if (watched && this.key) this.d.onWatched?.(this.key, raw);
    else if (watched) {
      const weapons = this.weapons;
      this.last = { raw, weapons, like: null, turf: film.top <= 180 };
      this.likes(raw).then((like) => this.last?.raw === raw && (this.last = { ...this.last, like: like as Record<string, number>[], weapons: like.map((l) => best(l)) })).catch(() => {});
    } else if (film.to - film.from > 25) {
      const a = { raw, zeroAt: this.wall() - (this.now() - film.zero) * 1000, clips: this.clips };
      this.aside.push(a);
      while (this.aside.length > ASIDE || (this.aside[0] && this.wall() - this.aside[0].zeroAt > ASIDE_MS)) this.aside.shift();
      this.d.onEnd?.(a);
    }
    this.clips = [];
    this.key = this.L = null;
    this.guesses = [];
    this.weapons = Array(8).fill(null);
    // Whatever comes next starts as a match.
    this.watching = this.said = false;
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
    const cur = this.cur;
    return this.mode === "watch" && cur?.running && cur.rows.length > 12 ? { raw: finish(cur) as Raw, turf: this.L !== 300 && cur.top <= 180 && !cur.rows.some((r) => r.n.some((n) => n >= 0)), cards: this.cards } : null;
  }

  /** What a page may know: nothing at all of a match being played. */
  view(): LiveState {
    const cur = this.cur, t = this.now();
    if (this.mode !== "watch" || !cur) return { mode: this.mode === "watch" ? "idle" : this.mode } as LiveState;
    if (this.shown && t - this.shown.t < 0.15) return this.shown.view;
    const L = this.L ?? (cur.top > 170 ? 180 : 300), row = cur.rows.at(-1)!, sec = row.t - cur.zero;
    if (t - this.sheet.at > 1.5) this.sheet = { at: t, ready: (finish(cur) as Raw).ready };
    // On pause, the clock itself says where the replay is.
    const still = this.pace.still(t), at = still ? L - this.pace.stop!.sec - 0.5 : sec + L + Math.min(0.5, t - row.t);
    const view: LiveState = {
      mode: "watch", t: Math.round(Math.max(0, at) * 10) / 10, still, key: this.key, guesses: this.guesses,
      places: row.dead.map((d, k) => ({ down: d > 0.45, ready: this.sheet.ready[k]?.some(([a, b]) => sec >= a - 0.2 && sec <= b + 1.8) ?? false })),
      counts: [0, 1].map((s) => cur.rows.findLast((r) => r.n[s] >= 0)?.n[s] ?? null), weapons: this.weapons, turf: L === 180,
    };
    this.shown = { t, view };
    return view;
  }
}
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
const best = (l: Record<string, number> | null) => {
  const b = l && Object.entries(l).reduce((x, y) => (y[1] > x[1] ? y : x), ["", 0] as [string, number]);
  return b && b[1] >= 0.5 ? b[0] : null;
};

/** A reading put aside, as the film of the match SplatNet gave. `art`: the pictures of the weapons, to know who put the player down. */
export function filmOf(a: Aside, m: Pick<MatchRow, "durationSec"> & { rule: Rule }, seats: Seat[], like: (Record<string, number> | null)[], art?: Map<string, Float32Array>): Film | null {
  const players = seats.map((s) => ({ ord: s.ord, team: s.team === "mine" ? "us" : "them", deaths: s.deaths, kills: s.kills, isSelf: s.isSelf, weaponId: s.weaponId }));
  const film = settle(a.raw, { rule: m.rule, duration: m.durationSec, players }, (k: number, p: { weaponId: string }) => like[k]?.[p.weaponId] ?? null) as Film | null;
  if (!film || !art || !a.raw.causes?.length) return film;
  const by = blame(a.raw.causes.map((c) => ({ ...c, t: c.t + lengthOf(m.rule) })), film, (k) => art.get(seats.find((s) => s.ord === film.who[k])?.weaponId ?? ""));
  return by.length ? { ...film, by } : film;
}
