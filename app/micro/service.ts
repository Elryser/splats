// Talking to SPLATS (1.9.1), or writing to it (1.9.2). Off until the player turns it on in Settings > The voice, and nothing of
// it is on the PC before that (pack.ts). This part keeps the settings and gives the program that listens its orders
// (link.ts); what it hears, or what is typed, goes to the brain (brain.ts), which is in the downloaded pack too.
import { join } from "node:path";
import type { App } from "../app.ts";
import { uiLang } from "../lang.ts";
import type { Part, Pick } from "../coach/voice.ts";
import { type Brain, type ChatStep, loadBrain, type WindowOrder } from "./brain.ts";
import { MicroLink } from "./link.ts";
import { type Level, Pack } from "./pack.ts";

export type MicroSettings = {
  /** The microphone; and questions in writing, which need no microphone. */
  on: boolean;
  text: boolean;
  /** The microphone's id; empty: Windows' own choice. */
  device: string;
  /** What the player calls it. */
  name: "splats" | "coach";
  /** The microphone is closed during a voice call; while OBS is live. */
  call: boolean;
  live: boolean;
  /** Ctrl+Shift+F1 to F12 opens and closes the microphone; 0: no shortcut. */
  key: number;
  /** How often its answers come with a piece of advice (1.9.2): 0 never, 1 now and then, 2 often. */
  coach: 0 | 1 | 2;
  /** The chat bubble at the corner of the pages (1.9.3), while the player's own language model is on. */
  bubble: boolean;
};
export const MICRO_DEFAULT: MicroSettings = { on: false, text: false, device: "", name: "splats", call: true, live: true, key: 0, coach: 2, bubble: true };
export function cleanMicro(v: unknown, cur: MicroSettings = MICRO_DEFAULT): MicroSettings {
  const x = (v && typeof v === "object" ? v : {}) as Record<string, unknown>, bool = (k: "on" | "text" | "call" | "live" | "bubble") => (typeof x[k] === "boolean" ? x[k] as boolean : cur[k]);
  return {
    // deno-lint-ignore no-control-regex -- an id written by another program: one line of it, nothing else
    on: bool("on"), text: bool("text"), bubble: bool("bubble"), call: bool("call"), live: bool("live"), device: typeof x.device === "string" && x.device.length < 390 && !/[\u0000-\u001f]/.test(x.device) ? x.device : cur.device,
    name: x.name === "coach" || x.name === "splats" ? x.name : cur.name, key: Number.isInteger(x.key) && (x.key as number) >= 0 && (x.key as number) <= 12 ? x.key as number : cur.key,
    coach: x.coach === 0 || x.coach === 1 || x.coach === 2 ? x.coach : cur.coach,
  };
}

export class Micro {
  readonly pack: Pack;
  readonly link: MicroLink;
  private brain: Brain | null = null;
  private waking: Promise<Brain> | null = null;
  private levelTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private app: App, private o: { say: (parts: Part[], light?: string) => void; stop: () => void; window: (order: WindowOrder) => boolean; show: (page?: string) => void; pick?: Pick; pack?: Pack; now?: () => Date }) {
    this.pack = o.pack ?? new Pack(join(app.paths.data, "micro"), app.log);
    this.link = new MicroLink({
      heard: (h) => void this.brain?.hear(h).catch((e) => app.log.warn("micro: no answer", e)),
      state: () => this.tell(),
      flip: () => this.tell(),
      ready: (r) => app.log.info(`micro: listening for ${r.kept} sentences${r.left ? `, ${r.left} left out` : ""}`),
    });
  }
  private get settings() {
    return this.app.settings();
  }
  /** What the player may do with it now: "talk", "write", or null (not installed, or off). */
  level(): "talk" | "write" | null {
    const { micro: s, lang } = this.settings, st = this.pack.state(lang);
    return s.on && st.ready ? "talk" : (s.text || s.on) && st.brain ? "write" : null;
  }
  /** Whether the chat bubble is there: asked with each status, so without waking the assistant (its file is voice/ai.ts). */
  bubble(): boolean {
    if (!this.settings.micro.bubble || !this.level() || !this.app.accountId) return false;
    try {
      const x = JSON.parse(this.app.repo.getMeta("ai") ?? "{}") as { when?: string; key?: string; provider?: string };
      return !!x.when && x.when !== "off" && (!!x.key || x.provider === "other");
    } catch {
      return false;
    }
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
    const { micro: s, lang } = this.settings, id = this.app.accountId, st = this.pack.state(lang);
    // Another language of the app, or a new version of SPLATS: what is missing is downloaded, the rest is kept.
    if (this.pack.available() && !st.error && st.progress === null) {
      if (s.on && st.model && !st.ready) return void this.install("voice");
      if (s.text && st.brain && !this.pack.current()) return void this.install("text");
    }
    this.tell();
    if (!s.on && !s.text) this.forget();
    if (!s.on || !st.ready || !id) return this.link.configure(null);
    const { wake, stops, loose, always, phrases } = (await this.wake()).learn();
    this.link.configure({ model: Pack.id(lang), device: s.device, mask: (s.call ? 1 : 0) | (s.live ? 2 : 0), key: s.key, wake, stops, loose, always }, phrases);
  }
  /** A question in writing (1.9.2), and its answer; null: the assistant is not installed. */
  async ask(text: string): Promise<Awaited<ReturnType<Brain["ask"]>> | null> {
    if (!this.pack.state(this.settings.lang).brain || !this.app.accountId) return null;
    return await (await this.wake()).ask(text);
  }
  /** The same for a question that comes from Discord (1.9.3): it only informs. */
  async answer(text: string, ai: boolean): Promise<string | null> {
    if (!this.level() || !this.app.accountId) return null;
    return await (await this.wake()).tell?.(text, ai) ?? null;
  }
  /** The chat bubble (1.9.3); null: the assistant is not installed. */
  async chat(what: "view" | "ask" | "clear", body?: Record<string, unknown>, o?: { step?: (s: ChatStep) => void; signal?: AbortSignal }): Promise<unknown> {
    return this.level() && this.app.accountId ? await (await this.wake()).chat?.(what, body, o) ?? null : null;
  }
  /** The player's own language model (1.9.2): its settings live with the assistant; null while it is not installed. */
  async ai(what: Parameters<Brain["ai"]>[0], body?: Record<string, unknown>): Promise<unknown> {
    return this.pack.state(this.settings.lang).brain && this.app.accountId ? await (await this.wake()).ai(what, body) : null;
  }
  /** What understands is only loaded once it is needed. */
  private async wake(): Promise<Brain> {
    if (this.brain) return this.brain;
    const { app, o } = this;
    return this.brain = await (this.waking ??= loadBrain({
      app, link: this.link, say: o.say, stop: o.stop, window: o.window, show: o.show, sleep: (on) => this.sleep(on), dir: this.pack.voiceDir, pick: o.pick, now: o.now,
    }).finally(() => (this.waking = null)));
  }
  private forget(): void {
    this.brain?.close();
    this.brain = null;
  }
  /** Stops the program and waits: its files are about to change. */
  private free = async () => {
    if (this.told !== "0") this.write(this.told = "0");
    this.forget();
    for (let i = 0; i < 40 && this.link.state().linked; i++) await new Promise((r) => setTimeout(r, 250));
  };
  async install(level: Level = "voice"): Promise<boolean> {
    const lang = this.settings.lang, ok = await this.pack.install(lang, this.free, level);
    this.told = "";
    // The language may have changed in the meantime.
    if (ok) await this.apply();
    else this.tell();
    return ok;
  }
  /** "voice": only what listens; else everything. */
  async uninstall(level?: Level): Promise<void> {
    await this.app.saveSettings({ micro: { ...this.settings.micro, on: false, ...(level === "voice" ? {} : { text: false }) } });
    if (level === "voice") return await this.pack.removeVoice(this.free);
    await this.pack.remove(this.free);
    // What the coach had noted of its own advice goes too, and the key of the player's language model.
    for (const k of [...this.app.repo.metaByPrefix("coach:").keys(), "ai"]) this.app.repo.deleteMeta(k);
  }
  /** OBS is live, as the Studio's own link with it says (it may run on another PC). */
  onAir = (on: boolean) => this.link.live(on);

  // ---------------------------------------------------------------- the conversation (the brain's)

  /** The player asked for silence: no sentence between the matches until the session is over. */
  hushed = () => this.brain?.hushed() ?? false;
  sessionOver = () => this.brain?.sessionOver();
  offerBreak = (): Part[] => (this.listening() ? this.brain?.offerBreak() ?? [] : []);
  coach = (): Part[] => this.brain?.coach() ?? [];
  shown = (body: Record<string, unknown>) => this.brain?.shown(body);
  dictate = (on: boolean, chat = false) => this.brain?.dictate(on, chat);
  /** Closes the microphone, or opens it again: the page, the shortcut and the icon near the clock do the same. */
  sleep(on: boolean): void {
    this.link.pause(on);
    this.tell();
  }

  // ---------------------------------------------------------------- the settings page

  state(level = false) {
    const { micro: settings, lang } = this.settings, st = this.link.state();
    // The page shows what can be asked: what knows it is loaded, for the next look.
    if (!this.brain && this.level() && this.app.accountId) this.wake().catch((e) => this.app.log.warn("micro: the assistant could not be loaded", e));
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
      level: Date.now() - this.link.level.at < 1500 ? this.link.level.v : 0, hushed: this.hushed(), ...(this.brain?.state() ?? { heard: null, missed: [], pauseUntil: null, asks: {}, called: {} }),
    };
  }
  close(): void {
    this.forget();
    if (this.levelTimer !== null) clearTimeout(this.levelTimer);
    this.link.close();
  }
}
