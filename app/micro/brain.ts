// What understands the player, answers, coaches and drives SPLATS by voice (1.9.2). None of it comes with SPLATS: it is in
// the pack downloaded with the microphone (pack.ts), taken away with it, and only loaded while the microphone may listen.
// In the repository it is the folder voice/. Here is only what the two sides say to each other.
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { App } from "../app.ts";
import type { Part, Pick } from "../coach/voice.ts";
import type { Heard, MicroLink } from "./link.ts";

/** An order for the open windows of SPLATS (voice/pilot.js does it); `n` tells which one an answer is about. */
export type WindowOrder = { do: string; n?: number; [k: string]: unknown };
export type Host = {
  app: App;
  link: MicroLink;
  /** `light`: also an alarm, for a player who cannot hear it ("win": good news). */
  say: (parts: Part[], light?: string) => void;
  stop: () => void;
  /** To the open windows; false: there is none. */
  window: (order: WindowOrder) => boolean;
  /** Opens SPLATS's window on the PC, or brings it in front, on a page. */
  show: (page?: string) => void;
  /** Closes the microphone, or opens it again. */
  sleep: (on: boolean) => void;
  /** Where the pack is, and the port SPLATS answers on (its pages are read there). */
  dir: string;
  pick?: Pick;
  now?: () => Date;
  /** For the tests: what stands for the network. */
  get?: typeof fetch;
};
/** What the assistant looks at before it answers: for the bubble. */
export type ChatStep = { kind: string; text: string };
export type HeardLine = { text: string; ask: string | null; answer: string; at: string };
export interface Brain {
  /** What must be listened for; `phrases` only when they changed. `loose`, `always`: what is heard again without the list. */
  learn(): { wake: string[]; stops: string[]; loose: string[]; always: boolean; phrases?: string[] };
  hear(h: Heard): Promise<void>;
  /** The same in writing (1.9.2): a question typed in SPLATS, its answer given back. Nothing is said aloud. */
  ask(text: string): Promise<{ parts: Part[]; ask: string | null; page: string | null; listen: boolean; /** What can be answered with a click. */ next: string[]; /** It has only done something, which shows: nothing to read. */ done: boolean }>;
  /** A question from the player's Discord server (1.9.3): figures only, nothing is done, nobody is named. */
  tell?(text: string, ai: boolean): Promise<string | null>;
  /** The chat bubble (1.9.3): what was said, a question (what it looks at is told as it goes), or a new conversation. */
  chat?(what: "view" | "ask" | "clear", body?: Record<string, unknown>, o?: { step?: (s: ChatStep) => void; signal?: AbortSignal }): Promise<unknown>;
  /** The player's own language model, for the settings page: what is set, a change, the models of the account, a try. */
  ai(what: "view" | "save" | "models" | "test", body?: Record<string, unknown>): Promise<unknown>;
  /** What a window did with an order, or shows. */
  shown(body: Record<string, unknown>): void;
  /** The player clicked the microphone of the search: what is said next goes there. */
  dictate(on: boolean, /** To the chat bubble. */ chat?: boolean): void;
  /** After a losing streak, the voice may offer to time a break: a yes is enough. */
  offerBreak(): Part[];
  /** A word of the coach on the match that has just ended; empty: nothing worth saying. */
  coach(): Part[];
  hushed(): boolean;
  sessionOver(): void;
  /** For the settings page. */
  state(): { heard: HeardLine | null; missed: HeardLine[]; pauseUntil: string | null; asks: Record<string, string[]>; called: Record<string, string> };
  close(): void;
}

export async function loadBrain(host: Host): Promise<Brain> {
  const m = await import(pathToFileURL(join(host.dir, "main.ts")).href) as { create: (h: Host) => Brain };
  return m.create(host);
}
