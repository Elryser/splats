// The studio (1.6): one per SPLATS. Holds the show of each account, the link with OBS and the pages that follow it
// live (the studio itself, the phone, the screen given to OBS). Every change goes through `write`, which tells them.
import { join } from "node:path";
import type { App } from "../app.ts";
import type { Repo } from "../db/repo.ts";
import { Localizer } from "../lexicon/localize.ts";
import { isCoopStage, versusTwin } from "../lexicon/stages.ts";
import { cleanObs, type ObsConfig, ObsLink } from "./obs_ws.ts";
import { addAir, goToScene, type ObsHealth, obsHealth, obsPicture, obsScenes, playReplay, renewPages } from "./obs_actions.ts";
import { Reading } from "./reading.ts";
import { Skins } from "./skins.ts";
import { firstSide, type Result } from "./result.ts";
import { cleanShow, currentGame, dropRead, emptyShow, fillFromMatch, fillFromResult, hasResult, moment, type Scene, SCENES, setScene, type Show, type Side } from "./show.ts";

const OBS_KEY = "obs";
const showKey = (acc: string) => `studio:${acc}`;
/** Without a new match for this long, SPLATS stops looking for the next one every 30 seconds. */
const LIVE_MS = 2 * 3600_000;
/** A show nobody touched for this long is over. */
const FORGOTTEN_MS = 8 * 3600_000;
const POP_MS = 14_000, ACH_MS = 9000, BEAT_MS = 25_000, HEALTH_MS = 3000;
/** The link is kept this long after the last page left, so a reload does not cut it. */
const LINGER_MS = 60_000;
/** The pictures kept to prepare the live reading: one every 2 seconds, 15 minutes at most. */
const SHOT_MS = 2000, MAX_SHOTS = 450;
/** A page of OBS from before 1.7.1 reads again every 20 seconds at most: silent for longer, it is gone. */
const OLD_MS = 25_000, QUIET_MS = 6000;

/** What is remembered about OBS: how to reach it, the scene of each moment, the slow motion, the phone as a remote. */
export type ObsPrefs = ObsConfig & { map: Partial<Record<Scene, string>>; speed: number; remote: boolean };

export function readObs(repo: Repo): ObsPrefs {
  let v: Record<string, unknown> = {};
  try {
    v = JSON.parse(repo.getMeta(OBS_KEY) ?? "{}") ?? {};
  } catch { /* unreadable: as new */ }
  return cleanPrefs(v);
}
function cleanPrefs(raw: Record<string, unknown>, cur?: ObsPrefs): ObsPrefs {
  const m = (raw.map && typeof raw.map === "object" ? raw.map : cur?.map ?? {}) as Record<string, unknown>, speed = Number(raw.speed ?? cur?.speed ?? 50);
  return {
    ...cleanObs(raw, cur), map: Object.fromEntries(SCENES.filter((s) => typeof m[s] === "string" && m[s]).map((s) => [s, String(m[s]).slice(0, 200)])),
    speed: [25, 50, 75, 100].includes(speed) ? speed : 50, remote: typeof raw.remote === "boolean" ? raw.remote : cur?.remote ?? false,
  };
}

export class Studio {
  readonly link: ObsLink;
  /** The match on screen, counted by itself (1.9.6). */
  readonly reading: Reading;
  /** The player's own pictures for the screen given to OBS (1.9.7). */
  readonly skins: Skins;
  v = 1;
  /** A slow motion is on air. */
  replaying = false;
  /** Alone: the match that has just ended, shown for a few seconds. */
  pop: { key: string; until: number } | null = null;
  /** Alone: what the player has just unlocked (1.9). */
  ach: { ids: string[]; until: number } | null = null;
  health: ObsHealth | null = null;
  /** 1.8: results of a player whose teams are not known yet. */
  pending: Result[] = [];
  shots: { source: string; list: Uint8Array[]; timer: ReturnType<typeof setInterval> | null; error: string | null } = { source: "", list: [], timer: null, error: null };
  /** Until then, a reading by an old page is one it had begun before being renewed. */
  quietUntil = 0;
  private oldAt = 0;
  private oldTimer: ReturnType<typeof setTimeout> | null = null;
  private renewed = false;
  private pages = new Set<{ send: (text: string) => void; close: () => void }>();
  private linger: ReturnType<typeof setTimeout> | null = null;
  private pulse: ReturnType<typeof setInterval> | null = null;

  constructor(private app: App) {
    this.reading = new Reading(app, this);
    this.skins = new Skins(join(app.paths.data, "skins"));
    this.skins.list().then((l) => l.length && this.tell(), (e) => app.log.warn("the skins were not read", e));
    this.link = new ObsLink({
      onState: (s) => {
        if (s === "on") {
          this.look();
          this.renew();
        } else {
          this.health = null;
          app.micro.onAir(false);
        }
        this.tell();
      },
      onEvent: (type, data) => {
        if (type === "CurrentProgramSceneChanged") this.follow(String(data.sceneName ?? "")).catch((e) => app.log.warn("following OBS failed", e));
        if (/^(CurrentProgramScene|SceneList|StreamState|RecordState|ReplayBufferState)Changed$/.test(type)) {
          this.look();
          this.tell();
        }
      },
    });
  }

  // ---------------------------------------------------------------- OBS after an update

  /** OBS shows a page it opened before the update (1.7.1): its screen is the one of the version before. */
  get old() {
    return Date.now() - this.oldAt < OLD_MS;
  }
  /** A screen has just been read; `v` is the version the page was made with, which it says since 1.7.1. */
  seen(agent: string | null, v: string | null) {
    if (v !== null || !/\bOBS\//.test(agent ?? "") || Date.now() < this.quietUntil) return;
    const known = this.old;
    this.oldAt = Date.now();
    if (this.oldTimer !== null) clearTimeout(this.oldTimer);
    Deno.unrefTimer(this.oldTimer = setTimeout(() => this.tell(), OLD_MS + 50));
    if (!known) this.tell();
    this.renew();
  }
  /** Through the link, and once: a source renewed again and again would blink on air. */
  private renew() {
    if (this.renewed || !this.old || this.link.state !== "on") return;
    this.renewed = true;
    renewPages(this.link).then((n) => {
      if (!n) return;
      this.oldAt = 0;
      this.quietUntil = Date.now() + QUIET_MS;
      this.app.log.info("OBS: the screen opened before the update was renewed", { sources: n });
      this.tell();
    }).catch((e) => this.app.log.warn("OBS: renewing the screen failed", e));
  }

  /** The pages read again: they only receive a number. */
  tell() {
    this.v++;
    for (const p of this.pages) p.send(`data: ${this.v}\n\n`);
  }

  show(acc: string, now = Date.now()): Show {
    let s: Show;
    try {
      s = cleanShow(JSON.parse(this.app.repo.getMeta(showKey(acc)) ?? "null"));
    } catch {
      return emptyShow();
    }
    // A map of Salmon Run could be chosen before 1.7: the map of the same name takes its place.
    if (s.games.some((g) => g.stageId && isCoopStage(g.stageId))) {
      const loc = new Localizer(this.app.repo.lexicon(), this.app.settings().lang);
      s = { ...s, games: s.games.map((g) => ({ ...g, stageId: g.stageId && versusTwin(loc, g.stageId) })) };
    }
    // Left on air and forgotten (SPLATS closed in between): today's matches are not those of that show.
    const last = Math.max(...[s.startedAt, s.moments.at(-1)?.at].map((x) => Date.parse(x ?? "") || 0));
    return s.onAir && now - last > FORGOTTEN_MS ? { ...s, onAir: false, card: null, until: null } : s;
  }
  write(acc: string, s: Show): Show {
    this.app.repo.setMeta(showKey(acc), JSON.stringify(s));
    this.tell();
    return s;
  }

  // ---------------------------------------------------------------- pages

  /** Server-sent events: OBS's screen follows within a few milliseconds, and nothing is asked in between. */
  stream(): Response {
    const text = new TextEncoder();
    let page: { send: (t: string) => void; close: () => void };
    const body = new ReadableStream<Uint8Array>({
      start: (c) => {
        page = {
          send: (t) => {
            try {
              c.enqueue(text.encode(t));
            } catch {
              this.leave(page);
            }
          },
          close: () => {
            try {
              c.close();
            } catch { /* already gone */ }
          },
        };
        this.pages.add(page);
        page.send(`retry: 1500\ndata: ${this.v}\n\n`);
        this.wake();
      },
      cancel: () => this.leave(page),
    });
    return new Response(body, { headers: { "content-type": "text/event-stream", "cache-control": "no-store", "x-content-type-options": "nosniff" } });
  }
  private leave(p: { close: () => void; send: (t: string) => void }) {
    this.pages.delete(p);
    if (this.pages.size) return;
    if (this.pulse !== null) clearInterval(this.pulse);
    this.pulse = null;
    if (this.linger !== null) clearTimeout(this.linger);
    this.linger = setTimeout(() => {
      this.linger = null;
      if (!this.pages.size && !this.shots.timer) this.link.stop();
    }, LINGER_MS);
    Deno.unrefTimer(this.linger);
  }
  /** OBS is only contacted while a page of the studio is open. */
  private wake() {
    if (this.linger !== null) clearTimeout(this.linger);
    this.linger = null;
    const cfg = readObs(this.app.repo);
    if (cfg.enabled && this.link.state === "off") this.link.configure(cfg);
    let beat = Date.now();
    this.pulse ??= setInterval(() => {
      if (this.link.state === "on") this.look();
      if (Date.now() - beat > BEAT_MS) {
        beat = Date.now();
        for (const p of this.pages) p.send(": still here\n\n");
      }
    }, HEALTH_MS);
    Deno.unrefTimer(this.pulse);
  }
  /** Closes the followers: a server cannot stop while they are open. They come back by themselves. */
  dropPages() {
    for (const p of this.pages) p.close();
    this.pages.clear();
  }
  stop() {
    this.reading.stop();
    this.dropPages();
    if (this.pulse !== null) clearInterval(this.pulse);
    if (this.linger !== null) clearTimeout(this.linger);
    if (this.shots.timer) clearInterval(this.shots.timer);
    this.pulse = this.linger = this.shots.timer = null;
    this.link.stop();
  }

  // ---------------------------------------------------------------- OBS

  prefs = () => readObs(this.app.repo);
  saveObs(raw: Record<string, unknown>): ObsPrefs {
    const cur = this.prefs(), next = cleanPrefs(raw, cur);
    this.app.repo.setMeta(OBS_KEY, JSON.stringify(next));
    const same = (["enabled", "host", "port", "password"] as const).every((k) => cur[k] === next[k]);
    if (!same || (next.enabled && (this.link.state === "off" || this.link.state === "bad_password"))) this.link.configure(next);
    // The live reading has a link of its own, to the same OBS (1.9.5).
    if (!(["host", "port", "password"] as const).every((k) => cur[k] === next[k])) this.app.live.apply();
    this.tell();
    return next;
  }
  private look() {
    obsHealth(this.link).then((x) => {
      this.health = x;
      this.app.micro.onAir(!!x?.streaming); // nobody talks to SPLATS on air (1.9.1)
    }).catch(() => {});
  }
  /** The time of the video being made: the stream's, else the recording's. */
  private async videoMs(): Promise<number | null> {
    if (this.link.state !== "on") return null;
    const x = await obsHealth(this.link).catch(() => null);
    return x?.streaming ? x.streamMs : x?.recording ? x.recordMs : null;
  }
  scenes = () => (this.link.state === "on" ? obsScenes(this.link).catch(() => null) : Promise.resolve(null));
  addScreen = (url: string) => addAir(this.link, url);

  async replay(): Promise<void> {
    if (this.replaying) return;
    try {
      await playReplay(this.link, { speed: this.prefs().speed, onStart: () => {
        this.replaying = true;
        this.tell();
      } });
    } finally {
      this.replaying = false;
      this.tell();
    }
  }
  output(what: "stream" | "record", on: boolean) {
    return this.link.request(what === "stream" ? (on ? "StartStream" : "StopStream") : on ? "StartRecord" : "StopRecord");
  }

  // ---------------------------------------------------------------- the show

  /** A scene of the show, and the scene of OBS chosen for it. */
  async scene(acc: string, scene: Scene, now: Date, o: { min?: number } = {}): Promise<Show> {
    const before = this.show(acc), first = !before.onAir;
    let s = setScene(first ? { ...before, moments: [], card: null } : before, scene, now, o);
    const at = await this.videoMs(), n = currentGame(s);
    if (first) s = moment(s, { kind: "start" }, now, at);
    if (scene === "live" && s.kind === "set" && n !== null) s = moment(s, { kind: "map", n: n + 1 }, now, at);
    if (scene === "between") s = moment(s, { kind: "between" }, now, at);
    if (scene === "end") s = moment(s, { kind: "end" }, now, at);
    this.write(acc, s);
    if (first) {
      this.app.syncs?.get(acc)?.triggerNow(); // the next matches are looked for more often from now on
      if (this.link.state === "on") this.link.request("StartReplayBuffer").catch(() => {}); // ready for a slow motion
    }
    const to = this.prefs().map[scene];
    if (to && this.link.state === "on" && !this.replaying) await goToScene(this.link, to).catch((e) => this.app.log.warn(`OBS scene "${to}" refused`, e));
    return s;
  }
  /** The scene changed in OBS itself (its window, a Stream Deck): the show follows, when that scene stands for one moment. */
  private async follow(name: string) {
    const acc = this.app.accountId, on = SCENES.filter((s) => this.prefs().map[s] === name);
    if (!acc || this.replaying || on.length !== 1) return;
    const s = this.show(acc);
    if (s.onAir && s.scene !== on[0]) await this.scene(acc, on[0], new Date());
  }
  async mark(acc: string, words: string, now: Date): Promise<Show> {
    const at = await this.videoMs();
    return this.write(acc, moment(this.show(acc), { kind: "mark", text: words }, now, at));
  }
  off(acc: string): Show {
    const s = this.show(acc);
    return this.write(acc, { ...s, onAir: false, card: null, until: null });
  }

  /** On air: matches are looked for every 30 seconds instead of every minute, never for hours on nothing. */
  live(acc: string, now = Date.now()): boolean {
    const s = this.show(acc);
    if (!s.onAir || s.scene === "end") return false;
    const last = Math.max(Date.parse(s.startedAt ?? "") || 0, Date.parse(this.app.repo.lastMatchEnd(acc) ?? "") || 0);
    return now - last < LIVE_MS;
  }

  /** New matches: the map just played goes into the set, or shows for a few seconds when streaming alone. */
  async onMatches(acc: string, keys: string[]): Promise<void> {
    const s0 = this.show(acc);
    if (!s0.onAir) return this.pages.size ? this.tell() : undefined;
    const ms = keys.map((k) => this.app.repo.getMatch(acc, k)).filter((m) => m !== null).sort((a, b) => a.playedAt.localeCompare(b.playedAt));
    let s = s0;
    const plays = !!s.own && !s.watch;
    // What was read on the picture gives way to the match itself, whoever played it (1.9.7).
    for (const m of ms) s = !plays ? s : m.mode === "private" ? fillFromMatch(s, m) ?? s : dropRead(s, Date.parse(m.playedAt) + m.durationSec * 1000);
    s = this.reading.correct(acc, s);
    if (s !== s0) {
      this.write(acc, s);
      if (s.look.autoScene && s.scene === "live") await this.scene(acc, "between", new Date());
      return;
    }
    const last = ms.at(-1);
    if (s.kind === "solo" && s.look.pop && last && last.playedAt >= (s.startedAt ?? "")) {
      this.pop = { key: last.key, until: Date.now() + POP_MS };
      Deno.unrefTimer(setTimeout(() => this.tell(), POP_MS + 50));
    }
    this.tell();
  }

  /** Achievements just announced (1.9): a few seconds on the player's own stream, never over a set someone casts. */
  onAchievements(acc: string, ids: string[]): void {
    const s = this.show(acc);
    if (!s.onAir || s.kind !== "solo" || !s.look.ach) return;
    this.ach = { ids, until: Date.now() + ACH_MS };
    Deno.unrefTimer(setTimeout(() => this.tell(), ACH_MS + 50));
    this.tell();
  }

  /**
   * Battles the account did not play (1.8), in the set. `known`: the names of each side, read again after each one.
   * `side`: the player's answer for the first one that waits. What nobody can tell stays in `pending`.
   */
  async onResults(acc: string, list: Result[], known: (s: Show) => { a: string[]; b: string[] }, o: { side?: Side } = {}): Promise<"added" | "asked" | "known" | "full"> {
    const s0 = this.show(acc), fresh = [...list].sort((x, y) => x.playedAt.localeCompare(y.playedAt)).filter((r) => !hasResult(s0, r));
    this.pending = [];
    if (!fresh.length) {
      this.tell();
      return "known";
    }
    let s = s0, added = 0, side = o.side ?? null;
    for (const [i, r] of fresh.entries()) {
      const first = side ?? firstSide(r, known(s));
      side = null;
      if (!first) {
        this.pending = fresh.slice(i);
        break;
      }
      const next = fillFromResult(s, r, first);
      if (next) added++;
      s = next ?? s;
    }
    if (added) {
      this.write(acc, s);
      if (s.onAir && s.look.autoScene && s.scene === "live") await this.scene(acc, "between", new Date());
    } else this.tell();
    return this.pending.length ? "asked" : added ? "added" : "full";
  }

  // ---------------------------------------------------------------- pictures, to prepare the live reading

  shoot(source: string | null) {
    if (this.shots.timer) clearInterval(this.shots.timer);
    this.shots.timer = null;
    if (!source) return this.tell();
    this.shots = { source, list: [], timer: null, error: null };
    let busy = false;
    this.shots.timer = setInterval(async () => {
      if (busy) return;
      busy = true;
      try {
        this.shots.list.push(await obsPicture(this.link, source));
        if (this.shots.list.length >= MAX_SHOTS) this.shoot(null);
      } catch (e) {
        this.shots.error = e instanceof Error ? e.message : String(e);
        this.shoot(null);
      } finally {
        busy = false;
      }
    }, SHOT_MS);
    Deno.unrefTimer(this.shots.timer);
    this.tell();
  }
}
