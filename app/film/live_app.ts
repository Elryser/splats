// The live reading inside SPLATS (1.9.5): its own link with OBS, the films made of what it put aside once SplatNet has the matches, and
// the moments OBS saved for it, which leave by themselves after a day.
import type { App } from "../app.ts";
import type { MatchRow, Rule } from "../types.ts";
import type { Seat } from "../db/repo.ts";
import { ObsLink } from "../studio/obs_ws.ts";
import { obsSources } from "../studio/obs_actions.ts";
import { readObs } from "../studio/service.ts";
import { prepare } from "../ui/js/vision/icons.js";
import type { Film } from "../ui/js/vision/facts.js";
import { type Aside, filmOf, Live, type LivePrefs, type Over, type Raw, readLive, saveLive } from "./live.ts";
import { dict, fill } from "../i18n_server.ts";
import { mediaLength, readPng } from "./pixels.ts";
import { knownMatches } from "./routes.ts";
import { cleanViews, type FilmView, keepFilm, sidesOf } from "./store.ts";
import { lengthOf } from "../ui/js/vision/settle.js";
import { Scenes } from "./scene.ts";
import { idOf, type Video } from "./videos.ts";
import { settled } from "./watched.ts";
import { namesFrom } from "../ui/js/vision/stage_name.js";
import { namesOf } from "../ui/js/vision/names.js";
import { learnMatch } from "./names.ts";
import { learnMode, modeSaid } from "./modes.ts";

/** Only the width is asked: with a height as well, OBS stretches any source that is not 16:9 (1.9.8). */
const RETRY_MS = 15_000, SHOT = { imageFormat: "bmp" };
/** Between two looks at which pictures of weapons are on this PC. */
const PICTURES_MS = 20_000, MORE_MS = 5000;
/** SplatNet lists a match a little after its end. */
const SYNC_AFTER_MS = 25_000, SYNC_EVERY_MS = 150_000;
/** The moments OBS saved leave after a day, and never weigh more than this together. */
const CLIPS_KEY = "liveClips", CLIP_MS = 24 * 3600_000, CLIPS_BYTES = 500_000_000;
export type Clip = { path: string; id: string; at: number; size: number; key: string | null };

export class LiveApp {
  readonly link: ObsLink;
  readonly live: Live;
  readonly scenes: Scenes;
  private art: { n: number; map: Promise<Map<string, Float32Array>> } | null = null;
  private artAt = -1e9;
  private known: { n: number; list: ReturnType<typeof knownMatches> } | null = null;
  private syncAt = 0;
  private sweeper: ReturnType<typeof setInterval> | null = null;
  private syncTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private app: App) {
    this.link = new ObsLink({ retryMs: RETRY_MS });
    this.scenes = new Scenes(app);
    this.live = new Live({
      linked: () => this.link.state === "on", prefs: () => this.prefs(), log: (text, e) => app.log.warn(text, e),
      shot: async (sourceName, imageWidth) => {
        const d = await this.link.request("GetSourceScreenshot", { sourceName, ...SHOT, imageWidth }), s = String(d.imageData ?? "");
        return Uint8Array.fromBase64(s.slice(s.indexOf(",") + 1));
      },
      sources: () => this.sources(),
      known: () => this.history(), film: (key) => (app.accountId ? app.repo.film(app.accountId, key)?.film as Film | undefined : undefined) ?? null, art: () => this.pictures(),
      onEnd: () => this.soon(), saveClip: () => this.saveClip(),
      // Asked for each picture of a match: joined on the way, it is followed from there.
      casting: () => app.studio.reading.casting() && app.studio.reading.follow(), onBegin: (start) => {
        app.journal.note("obs", "a match begins", { start });
        app.studio.reading.begin(start);
      }, onGoing: () => app.studio.reading.going(),
      onWide: (px, when) => void app.studio.reading.wide(px, when).catch((e) => app.log.warn("the stage was not looked for", e)),
      names: async () => namesFrom(JSON.parse(await Deno.readTextFile(new URL("../ui/names/stages.json", import.meta.url)))), onNamed: (no) => void app.studio.reading.named(no).catch((e) => app.log.warn("the next map was not written", e)),
      onMode: (look) => void app.studio.reading.announced(modeSaid(app.repo, look)).catch((e) => app.log.warn("the mode was not told to the studio", e)),
      onOver: (m) => void app.studio.reading.over(m).catch((e) => app.log.warn("the match on screen was not counted", e)),
      onJudged: (raw, won, share) => void app.studio.reading.judged(raw, won, share).catch((e) => app.log.warn("the judges were not heard", e)),
      onSettled: (key, won) => app.accountId && settled(app, app.accountId, key, won),
      onWatched: (key, raw) => void this.watched(key, raw).catch((e) => app.log.warn("the film of a replay was not kept", e)),
      onBalance: (us, them) => this.prefs().voice && app.speak(fill(dict(app.settings().lang).film.vs, { us, them })),
    });
  }

  prefs = (): LivePrefs => readLive(this.app.repo);
  /** Turned on or off, or another source: the link follows. */
  apply() {
    const obs = readObs(this.app.repo);
    if (!this.prefs().on) {
      this.live.stop();
      this.link.stop();
    } else {
      this.link.configure({ ...obs, enabled: true });
      this.live.start();
      this.pictures().catch(() => {});
      this.more();
    }
    if (this.sweeper !== null) clearInterval(this.sweeper);
    this.sweeper = null;
    if (this.clips().length || this.prefs().clips !== "none") {
      this.sweep().catch(() => {});
      this.sweeper = setInterval(() => this.sweep().catch((e) => this.app.log.warn("cleaning the moments failed", e)), 3600_000);
      Deno.unrefTimer(this.sweeper);
    }
  }
  save(p: LivePrefs) {
    saveLive(this.app.repo, p);
    // The studio's page shows whether the picture is read, wherever that was changed.
    this.app.studio.tell();
    this.apply();
  }
  stop() {
    this.live.stop();
    this.link.stop();
    if (this.sweeper !== null) clearInterval(this.sweeper);
    if (this.syncTimer !== null) clearTimeout(this.syncTimer);
    if (this.moreAt !== null) clearTimeout(this.moreAt);
    this.sweeper = this.syncTimer = this.moreAt = null;
  }

  /** The weapons this PC has never met: a match on the picture may show any of them (1.9.8). */
  private more() {
    if (this.moreAt !== null) clearTimeout(this.moreAt);
    this.moreAt = setTimeout(() => void this.app.everyWeapon(), MORE_MS);
    Deno.unrefTimer(this.moreAt);
  }
  private moreAt: ReturnType<typeof setTimeout> | null = null;

  /** What OBS can show: its sources with a picture, a capture card first, then the scene on air. */
  async sources() {
    const names = await obsSources(this.link), kinds = new Map(((await this.link.request("GetInputList")).inputs as { inputName: string; inputKind: string }[] ?? []).map((x) => [x.inputName, x.inputKind]));
    const rank = (k: string) => (/dshow|v4l2|av_capture|decklink|elgato/i.test(k) ? 0 : /window|game/i.test(k) ? 1 : 2);
    const list = names.map((name) => ({ name, kind: String(kinds.get(name) ?? "") })).filter((s) => !/image/i.test(s.kind)).sort((a, b) => rank(a.kind) - rank(b.kind));
    const scene = String((await this.link.request("GetCurrentProgramScene").catch(() => ({} as Record<string, unknown>))).currentProgramSceneName ?? "");
    return [...list, ...(scene ? [{ name: scene, kind: "scene" }] : [])];
  }

  /** Every match of the player's, as a picture may show it. */
  history() {
    const acc = this.app.accountId;
    if (!acc) return [];
    const n = this.app.repo.countMatches({ accountId: acc });
    if (this.known?.n !== n) this.known = { n, list: knownMatches(this.app, acc) };
    return this.known.list;
  }
  /** The weapons' pictures already on this PC, made ready once: whoever asks meanwhile waits for the same ones. Those that came since are taken a moment later (1.9.8). */
  pictures(): Promise<Map<string, Float32Array>> {
    const now = performance.now();
    if (this.art && now - this.artAt < PICTURES_MS) return this.art.map;
    this.artAt = now;
    const all = [...this.app.repo.lexicon().images].filter(([k, file]) => k.startsWith("weapon|") && this.app.images.has(file));
    if (this.art?.n !== all.length) this.art = { n: all.length, map: this.drawn(all) };
    return this.art!.map;
  }
  private async drawn(all: [string, string][]) {
    const map = new Map<string, Float32Array>();
    let since = performance.now();
    for (const [k, file] of all) {
      const png = await Deno.readFile(this.app.images.file(file)).then(readPng).catch(() => null);
      if (png) map.set(k.slice(7), prepare(png));
      // The pages and the reading go on meanwhile.
      if (performance.now() - since > 25) {
        await new Promise((r) => setTimeout(r, 5));
        since = performance.now();
      }
    }
    return map;
  }

  /** A match has just ended on screen: SplatNet is asked for it shortly after, and not twice in a row. */
  private soon() {
    if (this.syncTimer !== null) clearTimeout(this.syncTimer);
    const wait = Math.max(SYNC_AFTER_MS, this.syncAt + SYNC_EVERY_MS - Date.now());
    this.syncTimer = setTimeout(() => {
      this.syncAt = Date.now();
      if (this.app.accountId) this.app.syncs.get(this.app.accountId)?.triggerNow();
    }, wait);
    Deno.unrefTimer(this.syncTimer);
  }

  /** New matches: those that were read while they were played get their film, and the moments OBS saved. */
  async onMatches(acc: string, keys: string[]): Promise<string[]> {
    const done: string[] = [];
    if (!this.live.aside.length) return done;
    for (const m of this.app.repo.matchRows(acc, keys)) {
      const seats = this.app.repo.seats(acc, m.key), a = sidesOf(seats) && this.live.take(m);
      if (!a) continue;
      const had = this.app.repo.film(acc, m.key), film = filmOf(a, m, seats, await this.live.likes(a.raw), await this.pictures());
      if (film) this.names(m, a.raw, film, seats);
      if (film && !had && film.check.covered >= 0.6) {
        keepFilm(this.app.repo, acc, m, "obs", film);
        done.push(m.key);
      }
      await this.keepClips(acc, m, a, seats.find((s) => s.isSelf)!.ord);
    }
    return done;
  }

  /** The way the game writes the names of that match is learned: whoever is met again is known from the banners on (1.9.8). */
  private names(m: { key: string; rule: Rule }, raw: Raw, film: Film, seats: Seat[]) {
    const { cards, words } = raw as Raw & Partial<Pick<Over, "cards" | "words">>, me = film.who.indexOf(seats.find((s) => s.isSelf)?.ord ?? -1);
    if (!cards) return;
    const { tags, also } = namesOf({ cards, words }, { kills: film.eyes?.kills ?? [], who: me < 0 ? null : me, L: lengthOf(m.rule), down: film.down });
    learnMatch(this.app.repo, m.key, film, seats, [tags, also]);
    learnMode(this.app.repo, cards.mode, m.rule);
  }

  /** A replay of the history nobody had read yet: watching it to its end was reading it. The gauge and the splats are not the player's. */
  private async watched(key: string, raw: Raw) {
    const acc = this.app.accountId, m = acc && this.app.repo.matchRows(acc, [key])[0];
    if (!acc || !m || this.app.repo.film(acc, key)) return;
    const film = filmOf({ raw: { ...raw, eyes: undefined }, zeroAt: 0, clips: [] }, m, this.app.repo.seats(acc, key), await this.live.likes(raw), await this.pictures());
    if (film && film.check.covered >= 0.8) keepFilm(this.app.repo, acc, m, "obs", film);
  }

  // ---------------------------------------------------------------- the moments saved by OBS

  clips(): Clip[] {
    try {
      const v = JSON.parse(this.app.repo.getMeta(CLIPS_KEY) ?? "[]");
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  }
  private setClips = (l: Clip[]) => this.app.repo.setMeta(CLIPS_KEY, JSON.stringify(l));
  /** One of them as a recording, for the pages. */
  async clipFile(id: string): Promise<Video | null> {
    const c = this.clips().find((x) => x.id === id), st = c && await Deno.stat(c.path).catch(() => null);
    return c && st ? { id, path: c.path, name: c.path.split(/[\\/]/).at(-1)!, size: st.size, from: c.at, to: c.at, by: "name", plays: true } : null;
  }
  private async saveClip(): Promise<string | null> {
    const st = await this.link.request("GetReplayBufferStatus").catch(() => null);
    if (!st) return null; // not turned on in OBS's settings
    if (!st.outputActive) {
      await this.link.request("StartReplayBuffer").catch(() => {});
      return null; // nothing recorded yet: the next one will work
    }
    const saved = this.link.waitEvent("ReplayBufferSaved", 8000);
    await this.link.request("SaveReplayBuffer");
    const path = String((await saved)?.savedReplayPath ?? "");
    if (!path) return null;
    const size = (await Deno.stat(path).catch(() => null))?.size ?? 0;
    this.setClips([...this.clips(), { path, id: await idOf(path), at: Date.now(), size, key: null }]);
    return path;
  }
  private async keepClips(acc: string, m: MatchRow, a: Aside, me: number) {
    const L = lengthOf(m.rule), list = this.clips(), views: FilmView[] = [];
    for (const c of a.clips) {
      const own = list.find((x) => x.path === c.path), len = own && await mediaLength(c.path), end = c.at - a.raw.zero + L;
      if (!own || !len) continue;
      own.key = m.key;
      // What came before the match in a moment of its first seconds stays out.
      const cut = Math.max(0, len - end);
      views.push({ id: own.id, who: me, segs: [[cut, len, end - len + cut]], eyes: null, clip: true });
    }
    if (!views.length) return;
    this.setClips(list);
    this.app.repo.saveFilmExtra(acc, m.key, "views", cleanViews([...this.app.repo.filmExtra(acc, m.key, "views"), ...views], m.durationSec));
  }
  /** Files SPLATS asked OBS for, and no other: gone after a day, or as soon as they weigh too much together. */
  async sweep(now = Date.now()): Promise<number> {
    const list = this.clips(), gone: Clip[] = [];
    let weight = list.reduce((n, c) => n + c.size, 0);
    for (const c of [...list].sort((a, b) => a.at - b.at)) {
      if (now - c.at < CLIP_MS && weight <= CLIPS_BYTES) continue;
      const ok = await Deno.remove(c.path).then(() => true, (e) => e instanceof Deno.errors.NotFound);
      if (!ok) continue; // open somewhere: next time
      gone.push(c);
      weight -= c.size;
    }
    if (!gone.length) return 0;
    this.setClips(this.clips().filter((c) => !gone.some((g) => g.path === c.path)));
    for (const acc of this.app.repo.listAccounts().map((x) => x.id)) {
      for (const key of new Set(gone.flatMap((c) => (c.key ? [c.key] : [])))) {
        const views = this.app.repo.filmExtra(acc, key, "views") as FilmView[];
        if (views.some((v) => gone.some((g) => g.id === v.id))) this.app.repo.saveFilmExtra(acc, key, "views", views.filter((v) => !gone.some((g) => g.id === v.id)));
      }
    }
    return gone.length;
  }
}
