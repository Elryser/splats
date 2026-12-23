// Talking to SPLATS (1.9.1). Off until the player turns it on in Settings > The voice, and nothing that can listen is on the
// PC before that (pack.ts). This part keeps the settings, gives the program that listens its orders (link.ts), and leads the
// conversation: what was asked, what "and in Zones?" or "another one" means after it, a break that is over, a yes or a no.
import { join } from "node:path";
import type { App } from "../app.ts";
import { Localizer } from "../lexicon/localize.ts";
import { stageList } from "../lexicon/stages.ts";
import { uiLang } from "../lang.ts";
import type { Part, Pick } from "../coach/voice.ts";
import { varied, WAYS } from "../coach/voice.ts";
import { fill } from "../i18n_server.ts";
import { answer, type Question, type Reply } from "./answers.ts";
import { speechOf, tell } from "./langs.ts";
import { type Heard, MicroLink } from "./link.ts";
import { Pack } from "./pack.ts";
import { list, phrases, type Said, sentences, type Speech, spoken, understand, Understanding, wakeWords, ways } from "./understand.ts";

export type MicroSettings = {
  on: boolean;
  /** The microphone's id; empty: Windows' own choice. */
  device: string;
  /** What the player calls it. */
  name: "splats" | "coach";
  /** The microphone is closed during a voice call; while OBS is live. */
  call: boolean;
  live: boolean;
  /** Ctrl+Shift+F1 to F12 opens and closes the microphone; 0: no shortcut. */
  key: number;
};
export const MICRO_DEFAULT: MicroSettings = { on: false, device: "", name: "splats", call: true, live: true, key: 0 };
export function cleanMicro(v: unknown, cur: MicroSettings = MICRO_DEFAULT): MicroSettings {
  const x = (v && typeof v === "object" ? v : {}) as Record<string, unknown>, bool = (k: "on" | "call" | "live") => (typeof x[k] === "boolean" ? x[k] as boolean : cur[k]);
  return {
    // deno-lint-ignore no-control-regex -- an id written by another program: one line of it, nothing else
    on: bool("on"), call: bool("call"), live: bool("live"), device: typeof x.device === "string" && x.device.length < 390 && !/[\u0000-\u001f]/.test(x.device) ? x.device : cur.device,
    name: x.name === "coach" || x.name === "splats" ? x.name : cur.name, key: Number.isInteger(x.key) && (x.key as number) >= 0 && (x.key as number) <= 12 ? x.key as number : cur.key,
  };
}

/** How long it may be answered without its name: after an answer, after a question of its own. */
const FOLLOW_MS = 6000, ASKED_MS = 9000;
/** A conversation is over after this. */
const MEMORY_MS = 60_000, HUSH_MS = 3 * 3600_000;
/** Questions that "and in Zones?" asks again; "and after that?" goes one further. */
const BY_RULE = ["xp", "peak", "goal", "ghost", "top", "when", "map"], IN_TIME = ["next", "now", "left", "when"];
/** Nothing follows these. */
const CLOSED = ["thanks", "bye", "sleep", "hush", "open", "note", "joy"];
const WEAPONS = 12;

export class Micro {
  readonly pack: Pack;
  readonly link: MicroLink;
  private l: Speech | null = null;
  private known: Understanding | null = null;
  private names: string[] = [];
  private builtFor = "";
  private last: { said: Said; nth: number; at: number } | null = null;
  private lastParts: Part[] = [];
  private asked: { q: Question; until: number } | null = null;
  private pause: { minutes: number; until: number; timer: ReturnType<typeof setTimeout> } | null = null;
  private hushUntil = 0;
  private levelTimer: ReturnType<typeof setTimeout> | null = null;
  /** For the settings page: the last thing said to it, and its answer. Kept in memory only. */
  private heard: { text: string; ask: string | null; answer: string; at: string } | null = null;

  constructor(private app: App, private o: { say: (parts: Part[]) => void; stop: () => void; open: (page: string) => boolean; pick?: Pick; pack?: Pack; now?: () => Date }) {
    this.pack = o.pack ?? new Pack(join(app.paths.data, "micro"), app.log);
    this.link = new MicroLink({
      heard: (h) => void this.onHeard(h).catch((e) => app.log.warn("micro: no answer", e)),
      state: () => this.tell(),
      flip: () => this.tell(),
      ready: (r) => app.log.info(`micro: listening for ${r.kept} sentences${r.left ? `, ${r.left} left out` : ""}`),
    });
    this.pick = o.pick ?? varied();
  }
  private pick: Pick;
  private now = () => this.o.now?.() ?? new Date();
  private get settings() {
    return this.app.settings();
  }
  /** It hears the player at this moment. */
  listening = () => this.link.state().mic === "on";

  // ---------------------------------------------------------------- on and off

  /** For the launcher: whether the program must run ("1"), and whether the player closed the microphone ("2"). */
  private told = "";
  private tell(): void {
    const s = this.settings, v = s.micro.on && this.pack.state(s.lang).ready ? (this.link.state().paused ? "2" : "1") : "0";
    if (v === this.told) return;
    this.told = v;
    this.write(v);
  }
  /** Whole or not at all: the launcher reads it as soon as it changes. */
  private write(v: string): void {
    const file = join(this.app.paths.run, "micro");
    Deno.writeTextFileSync(`${file}.tmp`, `${v}\n`);
    Deno.renameSync(`${file}.tmp`, file);
  }

  /** After a change of the settings, of the language or of the account: the program gets its new orders. */
  async apply(): Promise<void> {
    const { micro: s, lang } = this.settings, id = this.app.accountId;
    // Another language of the app, or a new version of SPLATS: what is missing is downloaded, the rest is kept.
    if (s.on && this.pack.available() && this.pack.state(lang).model && !this.pack.state(lang).ready && !this.pack.state(lang).error) return void this.install();
    this.tell();
    if (!s.on || !this.pack.state(lang).ready || !id) {
      this.link.configure(null);
      if (!s.on) this.forget();
      return;
    }
    const what = this.learn(id);
    this.link.configure({ model: Pack.id(lang), device: s.device, mask: (s.call ? 1 : 0) | (s.live ? 2 : 0), key: s.key, wake: this.names, stops: list(this.l!.ask.hush).flatMap(ways) }, what);
    await Promise.resolve();
  }
  /** The sentences of the language, with the maps of the game and the player's weapons. */
  private learn(id: string): string[] | undefined {
    const { micro: s, lang } = this.settings, loc = new Localizer(this.app.repo.lexicon(), lang), maps = stageList(this.app.repo, id, loc);
    const weapons = [...this.app.repo.weaponCounts(id)].sort((a, b) => b.n - a.n).slice(0, WEAPONS).map((w) => ({ id: w.weaponId, name: loc.name("weapon", w.weaponId, w.weaponName) }));
    const key = JSON.stringify([lang, s.name, maps, weapons]);
    if (key === this.builtFor) return undefined;
    this.builtFor = key;
    this.l = speechOf(lang);
    this.names = wakeWords(this.l, s.name);
    const all = sentences(this.l, maps, weapons);
    this.known = new Understanding(this.l, all);
    return phrases(this.l, s.name, all);
  }
  /** Stops the program and waits: its files are about to change. */
  private free = async () => {
    if (this.told !== "0") this.write(this.told = "0");
    for (let i = 0; i < 40 && this.link.state().linked; i++) await new Promise((r) => setTimeout(r, 250));
  };
  async install(): Promise<boolean> {
    const lang = this.settings.lang, ok = await this.pack.install(lang, this.free);
    this.told = "";
    // The language may have changed in the meantime.
    if (ok) await this.apply();
    else this.tell();
    return ok;
  }
  async uninstall(): Promise<void> {
    await this.app.saveSettings({ micro: { ...this.settings.micro, on: false } });
    await this.pack.remove(this.free);
    this.builtFor = "";
  }
  /** OBS is live, as the Studio's own link with it says (it may run on another PC). */
  onAir = (on: boolean) => this.link.live(on);

  // ---------------------------------------------------------------- the conversation

  private forget(): void {
    if (this.pause) clearTimeout(this.pause.timer);
    this.pause = this.last = this.asked = this.heard = null;
    this.hushUntil = 0;
  }
  private line(key: string, vars: Record<string, unknown> = {}): string {
    const all = this.l!.say[key].split(WAYS);
    return tell(this.settings.lang, all[this.pick(`m.${key}`, all.length)], vars);
  }
  /** Says it, then listens for a while without asking for its name. */
  private speak(r: Reply, follow = FOLLOW_MS): void {
    if (r.parts.length) {
      this.lastParts = r.parts;
      this.o.say(r.parts);
    }
    if (r.ask) this.asked = { q: r.ask, until: Date.now() + ASKED_MS + 15_000 };
    if (r.ask || follow) this.link.open(r.ask ? ASKED_MS : follow);
  }

  private async onHeard(h: Heard): Promise<void> {
    if (!this.known || !this.l || !this.app.accountId) return;
    if (h.name && !h.text) return this.speak({ parts: [{ text: this.line("yes"), mood: "up" }] });
    const r = understand(this.known, this.names, h);
    if (h.talking) {
      // Over its own voice: "stop", or another question that says its name.
      if (r.said?.ask === "hush") return this.o.stop();
      if (!h.name) return;
    }
    // Without its name, only what answers it or follows from what it has just said.
    if (!h.name && (!r.said || r.score < 0.85 || r.conf < 0.7)) return;
    if (!r.said) {
      const called = r.missed || (r.nameConf == null && !!r.rest && r.rest.split(" ").length <= 6 && r.conf >= 0.6);
      if (!called) return;
      const text = this.line("missed");
      this.heard = { text: r.rest, ask: null, answer: text, at: this.now().toISOString() };
      return this.speak({ parts: [{ text, mood: "even" }] });
    }
    await this.obey(r.said, r.rest);
  }

  /** What was asked, once the conversation is taken into account. */
  private meant(said: Said): { said: Said; nth: number } | null {
    const prev = this.last && Date.now() - this.last.at < MEMORY_MS ? this.last : null;
    if (said.ask === "yes" || said.ask === "no") {
      const q = this.asked && Date.now() < this.asked.until ? this.asked.q : null;
      this.asked = null;
      if (!q) return null;
      return { said: { ...said, ask: said.ask === "no" ? "noOk" : q === "pause" ? "pause" : "resume" }, nth: 0 };
    }
    if (said.ask === "more") return prev ? { said: prev.said, nth: prev.nth + 1 } : { said: { ...said, ask: "help" }, nth: 0 };
    if (said.ask === "after") return prev && IN_TIME.includes(prev.said.ask) ? { said: prev.said.ask === "when" ? prev.said : { ...said, ask: "next" }, nth: ["next", "when"].includes(prev.said.ask) ? prev.nth + 1 : 0 } : { said: { ...said, ask: "next" }, nth: 0 };
    if (said.ask === "and" && prev && BY_RULE.includes(prev.said.ask)) return { said: { ...prev.said, slots: { ...prev.said.slots, ...said.slots } }, nth: 0 };
    return { said, nth: 0 };
  }

  async obey(asked: Said, text = asked.text): Promise<void> {
    const m = this.meant(asked), id = this.app.accountId;
    if (!m || !id) return;
    const { said, nth } = m, pick = this.pick, l = this.l!;
    let r: Reply;
    try {
      if (IN_TIME.includes(said.ask) || ["weapon", "play", "here", "hello"].includes(said.ask)) await this.app.schedules.refresh().catch(() => {});
      r = await answer(said, { app: this.app, id, now: this.now(), pick, l, nth, paused: !!this.pause });
    } catch (e) {
      // Nintendo or the network did not answer (friends, the top 500).
      this.app.log.warn(`micro: ${said.ask} failed`, e);
      r = { parts: [{ text: this.line("later"), mood: "even" }] };
    }
    if (!["repeat", "louder", "softer", "faster", "slower", "hush", "talk", "thanks"].includes(said.ask)) this.last = { said, nth, at: Date.now() };
    r = await this.act(r);
    this.heard = { text, ask: said.ask, answer: r.parts.map((p) => p.text).join(" "), at: this.now().toISOString() };
    this.app.log.debug(`micro: ${said.ask}`);
    this.speak(r, CLOSED.includes(said.ask) ? 0 : FOLLOW_MS);
    if (r.act?.do === "sleep") this.sleep(true);
  }

  private async act(r: Reply): Promise<Reply> {
    const a = r.act, id = this.app.accountId!, only = (key: string, mood: Part["mood"] = "even"): Reply => ({ ...r, parts: [{ text: this.line(key), mood }] });
    if (!a) return r;
    if (a.do === "pause") {
      this.stopPause();
      this.pause = { minutes: a.minutes, until: Date.now() + a.minutes * 60_000, timer: setTimeout(() => void this.pauseOver(a.minutes).catch((e) => this.app.log.warn("micro: end of the break", e)), a.minutes * 60_000) };
    } else if (a.do === "unpause") this.stopPause();
    else if (a.do === "note") this.app.repo.upsertReview(id, a.key, a.session, "asked");
    else if (a.do === "volume" || a.do === "rate") {
      const v = this.settings.voice;
      await this.app.saveSettings({ voice: { ...v, [a.do]: v[a.do] + a.by } });
    } else if (a.do === "hush") {
      this.o.stop();
      this.hushUntil = Date.now() + HUSH_MS;
      return only("hush");
    } else if (a.do === "talk") {
      this.hushUntil = 0;
      if (!this.settings.voice.on) await this.app.saveSettings({ voice: { ...this.settings.voice, on: true } });
    } else if (a.do === "open") return this.o.open(a.page) ? r : only("openNone");
    else if (a.do === "repeat") return this.lastParts.length ? { parts: this.lastParts } : only("repeatNone");
    return r;
  }

  private stopPause(): void {
    if (this.pause) clearTimeout(this.pause.timer);
    this.pause = null;
  }
  /** The break is over: it says so, with the maps of the moment, and waits for a yes. */
  private async pauseOver(minutes: number): Promise<void> {
    this.pause = null;
    const id = this.app.accountId;
    if (!id || !this.l) return;
    await this.app.schedules.refresh().catch(() => {});
    const now = await answer({ ask: "now", slots: {}, text: "" }, { app: this.app, id, now: this.now(), pick: this.pick, l: this.l, nth: 0, paused: false });
    this.speak({ parts: [{ text: this.line("pauseOver", { n: minutes }), mood: "up" }, ...now.parts.slice(0, 1)], ask: "back" });
  }

  /** The player asked for silence: no sentence between the matches until the session is over. */
  hushed = () => Date.now() < this.hushUntil;
  sessionOver(): void {
    this.hushUntil = 0;
  }
  /** After a losing streak, the voice between two matches may offer to time a break: a yes is enough. */
  offerBreak(): Part[] {
    if (!this.listening() || !this.l || this.pause) return [];
    this.asked = { q: "pause", until: Date.now() + ASKED_MS + 25_000 };
    this.link.open(ASKED_MS);
    return [{ text: this.line("askPause", { n: 5 }), mood: "even" }];
  }
  /** Closes the microphone, or opens it again: the page, the shortcut and the icon near the clock do the same. */
  sleep(on: boolean): void {
    this.link.pause(on);
    this.tell();
  }

  // ---------------------------------------------------------------- the settings page

  state(level = false) {
    const { micro: settings, lang } = this.settings, l = speechOf(lang), st = this.link.state();
    if (level && st.linked) {
      if (this.levelTimer === null) this.link.wantLevel(true);
      else clearTimeout(this.levelTimer);
      // The page asks again and again while it is open; then the program stops sending it.
      Deno.unrefTimer(this.levelTimer = setTimeout(() => {
        this.levelTimer = null;
        this.link.wantLevel(false);
      }, 4000));
    }
    return {
      available: this.pack.available(), settings, pack: this.pack.state(lang), sizes: this.pack.sizes(lang), lang: uiLang(lang), ...st,
      level: Date.now() - this.link.level.at < 1500 ? this.link.level.v : 0, heard: this.heard, pauseUntil: this.pause ? new Date(this.pause.until).toISOString() : null, hushed: this.hushed(),
      called: l.called,
      // One sentence for each thing it understands, to show what can be asked.
      asks: Object.fromEntries(Object.entries(l.ask).map(([k, v]) => [k, this.example(l, l.shown?.[k] ?? ways(list(v)[0])[0])])),
    };
  }
  /** "mes stats avec {weapon}", with the weapon played most. */
  private example(l: Speech, text: string): string {
    if (!text.includes("{")) return text;
    const id = this.app.accountId, top = id ? [...this.app.repo.weaponCounts(id)].sort((a, b) => b.n - a.n).find((w) => spoken(w.weaponName)) : null;
    const loc = new Localizer(this.app.repo.lexicon(), this.settings.lang);
    return fill(text, { page: list(l.pages.sessions)[0], n: list(l.numbers["10"])[0], rule: list(l.rules.zones!)[0], weapon: top ? loc.name("weapon", top.weaponId, top.weaponName) : "…" });
  }
  close(): void {
    this.stopPause();
    if (this.levelTimer !== null) clearTimeout(this.levelTimer);
    this.link.close();
  }
}
