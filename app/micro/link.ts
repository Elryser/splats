// The link with SPLATS-micro.exe (1.9.1, launcher/micro.c), the program that listens: its orders go down one stream of
// server-sent events, one line each ("name<tab>value"); what it hears and where it stands come back as small posts.
// Nothing listens while the program is not installed, not started, or not linked.

export type Device = { id: string; name: string };
/** on; off (paused, or closed for a call or a live); missing, denied (Windows' privacy settings), error; nofile: no language. */
export type MicState = "on" | "off" | "missing" | "denied" | "error" | "nofile";
export type Heard = {
  /** Its name was said; or SPLATS had asked something; or it was talking itself (only "stop" and the like come then). */
  name: boolean;
  open: boolean;
  talking: boolean;
  text: string;
  /** How sure Vosk is of each word, 0 to 1. */
  words: { word: string; conf: number }[];
  /** The same sound heard without the list (1.9.2), after a word that calls for it ("search..."): a player's name, a note. */
  free?: string;
};
export type MicroState = {
  linked: boolean;
  mic: MicState;
  code: string | null;
  paused: boolean;
  /** A voice call is on; OBS is live. */
  call: boolean;
  live: boolean;
  devices: Device[];
  /** Sentences the language file could not take (a word it does not know), for the log. */
  left: number;
  /** The shortcut was refused: another program has it. */
  keyTaken: boolean;
};
/** `loose`: the words after which anything may be said; `always`: every sentence is also heard without the list. */
export type Orders = { model: string; device: string; mask: number; key: number; wake: string[]; stops: string[]; loose?: string[]; always?: boolean };

type Hooks = { heard?: (h: Heard) => void; flip?: (paused: boolean) => void; state?: (s: MicroState) => void; ready?: (r: { kept: number; left: number }) => void };
const MICS: MicState[] = ["on", "off", "missing", "denied", "error", "nofile"];
/** One field of an order: no tab, no line break, nothing that ends it early. */
const field = (s: string) => s.replace(/[\t\r\n]+/g, " ");

export class MicroLink {
  private to: ((line: string) => void) | null = null;
  private end: () => void = () => {};
  private pulse: ReturnType<typeof setInterval> | null = null;
  private orders: Orders | null = null;
  private phrases: string[] = [];
  private st: Omit<MicroState, "linked"> = { mic: "off", code: null, paused: false, call: false, live: false, devices: [], left: 0, keyTaken: false };
  /** 0 to 100, while the settings page asks for it. */
  level: { v: number; at: number } = { v: 0, at: 0 };
  constructor(private on: Hooks = {}) {}

  state(): MicroState {
    return { linked: !!this.to, ...this.st, devices: this.st.devices };
  }

  /** What it must listen for; kept, and given again when it comes back. */
  configure(o: Orders | null, phrases: string[] = this.phrases): void {
    const same = JSON.stringify(phrases) === JSON.stringify(this.phrases) && this.orders?.model === o?.model;
    this.orders = o;
    this.phrases = phrases;
    this.brief(!same);
  }
  private brief(all: boolean): void {
    const o = this.orders;
    if (!o || !this.to) return;
    const list = (l: string[]) => `|${l.map((x) => field(x).replaceAll("|", " ")).join("|")}|`;
    this.send("set", o.model, o.device, String(o.mask), String(o.key), list(o.wake), list(o.stops), list(o.loose ?? []), o.always ? "1" : "0");
    if (all && this.phrases.length) this.send("phrases", this.phrases.map((x) => x.replaceAll("|", " ")).join("|"));
  }
  private send(...f: string[]): void {
    this.to?.(`data: ${f.map(field).join("\t")}\n\n`);
  }

  /** It may answer without SPLATS's name for a while, once SPLATS has stopped talking. */
  open = (ms: number, free = false) => this.send("open", String(ms), ...(free ? ["free"] : []));
  shut = () => this.send("shut");
  /** A window of SPLATS is talking (the voices of Windows: the launcher tells the program itself). */
  talk = (on: boolean) => this.send("talk", on ? "1" : "0");
  /** OBS is live, as SPLATS' own link with OBS tells it (it may run on another PC). */
  live = (on: boolean) => this.send("live", on ? "1" : "0");
  pause(on: boolean): void {
    this.st.paused = on;
    this.send("pause", on ? "1" : "0");
  }
  wantLevel = (on: boolean) => this.send("level", on ? "1" : "0");

  /** The program's stream; a new one takes the place of the last. */
  stream(): Response {
    const text = new TextEncoder();
    let mine: ((line: string) => void) | null = null;
    const body = new ReadableStream<Uint8Array>({
      start: (c) => {
        mine = (line) => {
          try {
            c.enqueue(text.encode(line));
          } catch {
            this.leave(mine);
          }
        };
        this.end(); // the last one, if it is still there
        this.to = mine;
        this.end = () => {
          try {
            c.close();
          } catch { /* already gone */ }
        };
        mine(": hello\n\n");
        if (this.st.paused) this.send("pause", "1");
        this.brief(true);
        this.pulse ??= setInterval(() => this.to?.(": still here\n\n"), 20_000);
        this.on.state?.(this.state());
      },
      cancel: () => this.leave(mine),
    });
    return new Response(body, { headers: { "content-type": "text/event-stream", "cache-control": "no-store", "x-content-type-options": "nosniff" } });
  }
  private leave(who: ((line: string) => void) | null): void {
    if (this.to !== who) return;
    this.to = null;
    if (this.pulse !== null) clearInterval(this.pulse);
    this.pulse = null;
    this.st = { ...this.st, mic: "off", code: null, call: false, live: false };
    this.on.state?.(this.state());
  }
  close(): void {
    this.leave(this.to);
    this.end();
    this.end = () => {};
  }

  /** A post of the program. */
  take(what: string, body: Record<string, unknown>): void {
    const yes = (k: string) => body[k] === true;
    if (what === "hello") {
      const l = Array.isArray(body.devices) ? body.devices as Record<string, unknown>[] : [];
      this.st.devices = l.filter((d) => d && typeof d.id === "string" && typeof d.name === "string").slice(0, 30).map((d) => ({ id: String(d.id).slice(0, 390), name: String(d.name).slice(0, 120) }));
      this.on.state?.(this.state());
    } else if (what === "state") {
      this.st.mic = MICS.find((m) => m === body.mic) ?? "error";
      this.st.code = typeof body.code === "string" && /^[0-9A-F]{8}$/.test(body.code) ? body.code : null;
      this.st.paused = yes("paused");
      this.st.call = yes("call");
      this.st.live = yes("live");
      this.on.state?.(this.state());
    } else if (what === "ready") {
      this.st.left = Number(body.left) || 0;
      this.on.ready?.({ kept: Number(body.kept) || 0, left: this.st.left });
    } else if (what === "key") this.st.keyTaken = body.ok === false;
    else if (what === "level") this.level = { v: Math.min(100, Math.max(0, Number(body.v) || 0)), at: Date.now() };
    else if (what === "flip") {
      this.st.paused = yes("paused");
      this.on.flip?.(this.st.paused);
    } else if (what === "heard") {
      const h = (body.heard && typeof body.heard === "object" ? body.heard : {}) as { text?: unknown; result?: unknown };
      const words = (Array.isArray(h.result) ? h.result as Record<string, unknown>[] : []).filter((w) => typeof w?.word === "string").map((w) => ({ word: String(w.word), conf: Number(w.conf) || 0 }));
      this.on.heard?.({ name: yes("name"), open: yes("open"), talking: yes("talking"), text: typeof h.text === "string" ? h.text.slice(0, 500) : "", words, ...(typeof body.free === "string" && body.free ? { free: body.free.slice(0, 500) } : {}) });
    }
  }
}
