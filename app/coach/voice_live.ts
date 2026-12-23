// The natural voices (1.9.1): Microsoft Edge has far livelier voices than Windows, but only a page can use them. When the
// player has chosen one, the engine hands the sentence to an open SPLATS window; the first one that takes it says it.
// Nobody there, or no sound after a few seconds: the voice of Windows says it instead.
import type { Part } from "./voice.ts";

export type Told = { n: number; parts: Part[]; voice: string; rate: number; volume: number };
type Page = { send: (t: string) => void; close: () => void };
/** How long a window has to take the sentence, then to start saying it. */
export const TAKE_MS = 2500, START_MS = 6000;
/** No answer of SPLATS lasts longer. */
const LONGEST_MS = 60_000;

export class VoiceRoom {
  private pages = new Set<Page>();
  private cur: { n: number; taken: boolean; timer: ReturnType<typeof setTimeout>; back: () => void } | null = null;
  private pulse: ReturnType<typeof setInterval> | null = null;
  private n = 0;
  /** Who said the last sentence: the page ("web"), or Windows in its place ("back"). */
  last: "web" | "back" | null = null;
  /** Told when a window starts and stops talking: the microphone hears it too. */
  onTalk: (on: boolean) => void = () => {};
  /** Runs while a window talks: closed or frozen in the middle of a sentence, it would never say it has finished. */
  private talking: ReturnType<typeof setTimeout> | null = null;
  constructor(private take = TAKE_MS, private start = START_MS, private longest = LONGEST_MS) {}

  /** Hands a sentence over; `back` says it with Windows if no window does. */
  say(told: Omit<Told, "n">, back: () => void): void {
    this.drop();
    this.last = null;
    if (!this.pages.size) return this.giveBack(back);
    const n = ++this.n;
    this.cur = { n, taken: false, back, timer: setTimeout(() => this.fail(n), this.take) };
    for (const p of [...this.pages]) p.send(`data: ${JSON.stringify({ n, ...told })}\n\n`);
  }
  /** Cuts short what a window is saying. */
  hush(): void {
    this.drop();
    for (const p of [...this.pages]) p.send("event: hush\ndata: 1\n\n");
  }
  /** Shows a page in the open windows (1.9.1, asked aloud); false: there is none. */
  open(page: string): boolean {
    for (const p of [...this.pages]) p.send(`event: page\ndata: ${JSON.stringify(page)}\n\n`);
    return this.pages.size > 0;
  }
  /** A window asks for the sentence: only the first one gets it. */
  claim(n: number): boolean {
    if (!this.cur || this.cur.n !== n || this.cur.taken) return false;
    clearTimeout(this.cur.timer);
    this.cur.taken = true;
    this.cur.timer = setTimeout(() => this.fail(n), this.start);
    return true;
  }
  /** It speaks, or it could not. False: too late, Windows has already spoken. */
  done(n: number, ok: boolean): boolean {
    if (!this.cur || this.cur.n !== n || !this.cur.taken) return false;
    if (!ok) this.fail(n);
    else {
      this.drop();
      this.last = "web";
      if (this.talking !== null) clearTimeout(this.talking);
      this.talking = setTimeout(this.over, this.longest);
      this.onTalk(true);
    }
    return true;
  }
  /** The window has finished. */
  over = (): void => {
    if (this.talking === null) return;
    clearTimeout(this.talking);
    this.talking = null;
    this.onTalk(false);
  };
  private fail(n: number) {
    if (this.cur?.n !== n) return;
    const { back } = this.cur;
    this.drop();
    this.giveBack(back);
  }
  private giveBack(back: () => void) {
    this.last = "back";
    back();
  }
  private drop() {
    if (this.cur) clearTimeout(this.cur.timer);
    this.cur = null;
  }

  /** Server-sent events: they reach a window that is behind the game, where timers are slowed down. */
  stream(): Response {
    const text = new TextEncoder();
    let page: Page;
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
        page.send("retry: 3000\n\n");
        this.pulse ??= setInterval(() => [...this.pages].forEach((p) => p.send(": still here\n\n")), 25_000);
      },
      cancel: () => this.leave(page),
    });
    return new Response(body, { headers: { "content-type": "text/event-stream", "cache-control": "no-store", "x-content-type-options": "nosniff" } });
  }
  private leave(p: Page) {
    this.pages.delete(p);
    if (!this.pages.size) this.over();
    if (this.pages.size || this.pulse === null) return;
    clearInterval(this.pulse);
    this.pulse = null;
  }
  close(): void {
    this.drop();
    for (const p of [...this.pages]) {
      p.close();
      this.leave(p);
    }
  }
}
