// A language model of the player's own (1.9.2), as an option beside SPLATS's answers: their account, their key, or a model that
// runs on their PC. This file only knows how to reach one; what is asked of it, and what is kept of its words, is in smart.ts.
// The key stays in SPLATS's database on this PC: never in a backup (LOCAL_META), never on the phone, never in the log, never
// given back to the page. Everything goes with the assistant's uninstall.
import type { App } from "splats/app.ts";

export const AI_META = "ai";
export type Provider = "openai" | "claude" | "gemini" | "mistral" | "other";
export type When = "off" | "lost" | "always";
export type AiError = "key" | "credit" | "busy" | "model" | "refused" | "down" | "net" | "empty" | "url";
type Limit = "max_tokens" | "max_completion_tokens";
/** `small`: the quick and cheap ones of the house, one of which is taken when the player has chosen none. */
const PLACES: Record<Provider, { url: string; small: RegExp; limit: Limit }> = {
  openai: { url: "https://api.openai.com/v1", small: /(^|-)(mini|nano|luna)(-|$)/, limit: "max_completion_tokens" },
  claude: { url: "https://api.anthropic.com/v1", small: /haiku/, limit: "max_tokens" },
  gemini: { url: "https://generativelanguage.googleapis.com/v1beta/openai", small: /flash/, limit: "max_tokens" },
  mistral: { url: "https://api.mistral.ai/v1", small: /small/, limit: "max_tokens" },
  // Any server that speaks like OpenAI's: on this PC (Ollama's address to begin with), or elsewhere.
  other: { url: "http://127.0.0.1:11434/v1", small: /./, limit: "max_tokens" },
};
/** Models that do something else than talk. */
const OTHER_JOB = /embed|tts|audio|realtime|transcri|whisper|image|dall|moderation|search|codex|live|veo|imagen|aqa|ocr|computer|robotics|instruct|guard|healthcare|vision|preview|-exp/i;

type Used = { month: string; n: number; input: number; output: number };
type Place = { key: string; url: string; model: string };
/** `saved`: what was set for the other providers, each with its own key, to go from one to the other. */
type Kept = Place & { provider: Provider; saved: Partial<Record<Provider, Place>>; when: When; /** Questions a month; 0: no limit. */ cap: number; used: Used; error: AiError | null };
export type Message = { role: "user" | "assistant"; content: string };
export class AiFailure extends Error {
  constructor(readonly code: AiError, detail = "") {
    super(`${code} ${detail}`.trim());
  }
}

/** The player has pressed "stop": nothing went wrong. */
export class Stopped extends Error {}
/** `room`: how long its answer may be; `waitMs`: how long it may take. */
export type Way = { room?: number; waitMs?: number; signal?: AbortSignal };

/** At home (this PC, the local network) any address; elsewhere only https: the key must not travel in clear. */
export function goodUrl(s: string): string | null {
  try {
    const u = new URL(s.trim()), home = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\])/.test(u.hostname) || u.hostname.endsWith(".local");
    if (u.username || u.password || u.search || u.hash) return null;
    return u.protocol === "https:" || (u.protocol === "http:" && home) ? u.href.replace(/\/+$/, "") : null;
  } catch {
    return null;
  }
}
/** The one taken when the player has chosen none: small, and the newest. */
export function pickModel(list: { id: string; at: number }[], small: RegExp): string | null {
  const talks = small.source === "." ? list : list.filter((m) => !OTHER_JOB.test(m.id)), some = talks.filter((m) => small.test(m.id));
  const figures = (id: string) => (id.match(/\d+/g) ?? []).map(Number).filter((n) => n < 1000);
  const newer = (a: string, b: string) => {
    const x = figures(a), y = figures(b);
    for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (y[i] ?? 0) - (x[i] ?? 0);
    return a.length - b.length;
  };
  return (some.length ? some : talks.length ? talks : list).toSorted((a, b) => b.at - a.at || newer(a.id, b.id))[0]?.id ?? null;
}

/** A long list of models brought down to the newest of each kind: "gemini-3.6-flash" and "gemini-3.8-flash" are one kind. */
export function shortList(list: { id: string; at: number }[], most = 7): string[] {
  // The same model may be there under a date, a number or "latest": its shortest name is taken.
  const bare = (id: string) => id.toLowerCase().replace(/-?\d{4}-?\d{2}-?\d{2}\b|-\d{3,}\b|-latest\b/g, ""), kind = (id: string) => bare(id).replace(/\d+(\.\d+)?/g, "").replace(/[-.]+/g, "-").replace(/-$/, "");
  const best = [...Map.groupBy(list, (m) => kind(m.id)).values()].map((l) => {
    const top = pickModel(l.map((m) => ({ id: bare(m.id), at: m.at })), /./);
    return l.filter((m) => bare(m.id) === top).sort((a, b) => a.id.length - b.id.length)[0];
  });
  return best.sort((a, b) => b.at - a.at || a.id.localeCompare(b.id)).slice(0, most).map((m) => m.id);
}

export class Ai {
  /** Which form of the request a model takes: the newest ones want other words than the older ones. */
  private form = new Map<string, number>();
  private chosen = "";
  constructor(private o: { app: App; now: () => Date; get?: typeof fetch; waitMs?: number }) {}

  // ---------------------------------------------------------------- what is kept

  private read(): Kept {
    let x: Partial<Kept> = {};
    try {
      x = JSON.parse(this.o.app.repo.getMeta(AI_META) ?? "{}");
    } catch { /* unreadable: as if there were none */ }
    const month = this.o.now().toISOString().slice(0, 7), provider = x.provider && x.provider in PLACES ? x.provider : "gemini";
    return { provider, saved: x.saved ?? {}, key: x.key ?? "", url: x.url ?? "", model: x.model ?? "", when: x.when ?? "off", cap: x.cap ?? 300, error: x.error ?? null, used: x.used?.month === month ? x.used : { month, n: 0, input: 0, output: 0 } };
  }
  private write(x: Kept): void {
    this.o.app.repo.setMeta(AI_META, JSON.stringify(x));
  }
  /** For the settings page: the key only by its end. */
  view() {
    const { key, saved, ...s } = this.read(), has = (p: Provider) => p !== s.provider && !!(saved[p]?.key || (p === "other" && saved[p]?.model));
    return { ...s, /** Those that can be taken with a click. */ linked: (Object.keys(PLACES) as Provider[]).filter(has), url: s.url || PLACES[s.provider].url, key: key ? `…${key.slice(-4)}` : "", ready: this.ready(), full: this.full(), providers: Object.keys(PLACES) };
  }
  save(body: Record<string, unknown>) {
    const s = this.read(), text = (k: string, most: number) => (typeof body[k] === "string" && (body[k] as string).length <= most ? (body[k] as string).trim() : null);
    const p = text("provider", 20) as Provider | null;
    // A key belongs to its provider: it stays with it, and is there again when the player comes back to it.
    if (p && p in PLACES && p !== s.provider) {
      s.saved = { ...s.saved, [s.provider]: { key: s.key, url: s.url, model: s.model } };
      Object.assign(s, { key: "", model: "", url: "", ...s.saved[p], provider: p, error: null }), this.chosen = "";
      delete s.saved[p];
    }
    const key = text("key", 400), url = text("url", 300), model = text("model", 200), when = text("when", 10);
    if (key !== null) s.key = key.replace(/\s+/g, ""), s.error = null, this.chosen = "";
    if (url !== null && s.provider === "other") {
      const good = goodUrl(url);
      if (!good) s.error = "url";
      else s.url = good, s.error = null, this.chosen = "";
    }
    if (model !== null) s.model = model, s.error = null;
    if (when === "off" || when === "lost" || when === "always") s.when = when;
    if (Number.isInteger(body.cap) && (body.cap as number) >= 0 && (body.cap as number) <= 100_000) s.cap = body.cap as number;
    if (!s.key && s.provider !== "other") s.when = "off";
    this.write(s);
    return this.view();
  }
  private full(s = this.read()): boolean {
    return s.cap > 0 && s.used.n >= s.cap;
  }
  /** It may be asked something now. */
  ready(): boolean {
    const s = this.read();
    return s.when !== "off" && (!!s.key || s.provider === "other") && !this.full(s);
  }
  always = () => this.read().when === "always" && this.ready();
  /** One more question put to it, whatever the number of exchanges it took. */
  count(): void {
    const s = this.read();
    s.used.n++;
    this.write(s);
  }

  // ---------------------------------------------------------------- reaching it

  private headers(s: Kept): Record<string, string> {
    const h: Record<string, string> = { "content-type": "application/json" };
    if (s.provider === "claude") return { ...h, "x-api-key": s.key, "anthropic-version": "2023-06-01" };
    return s.key ? { ...h, authorization: `Bearer ${s.key}` } : h;
  }
  private base = (s: Kept) => (s.provider === "other" && s.url) || PLACES[s.provider].url;
  private async call(s: Kept, path: string, body?: unknown, o: Way = {}): Promise<{ status: number; data: Record<string, unknown> }> {
    let r: Response;
    try {
      r = await (this.o.get ?? fetch)(`${this.base(s)}${path}`, { method: body ? "POST" : "GET", headers: this.headers(s), body: body ? JSON.stringify(body) : undefined, redirect: "error", signal: AbortSignal.any([AbortSignal.timeout(this.o.waitMs ?? o.waitMs ?? 20_000), ...(o.signal ? [o.signal] : [])]) });
    } catch {
      if (o.signal?.aborted) throw new Stopped();
      // The reason may hold the address or the key: only its kind is kept.
      throw new AiFailure("net");
    }
    const data = await r.json().catch(() => ({})) as Record<string, unknown>;
    return { status: r.status, data };
  }
  private static why = (status: number): AiError => (status === 401 || status === 403 ? "key" : status === 402 ? "credit" : status === 429 ? "busy" : status === 404 ? "model" : status >= 500 ? "down" : "refused");
  private lost(e: unknown): never {
    if (e instanceof Stopped) throw e;
    return this.fail((e as AiFailure).code);
  }
  private fail(code: AiError, detail = ""): never {
    const s = this.read();
    if (s.error !== code) this.write({ ...s, error: code });
    this.o.app.log.warn(`micro: the language model did not answer (${s.provider}, ${code}${detail ? `, ${detail}` : ""})`);
    throw new AiFailure(code, detail);
  }

  /** The models the player's account may use, and the one taken by itself. */
  async models(): Promise<{ list: string[]; /** One of each kind, for a short menu. */ short: string[]; auto: string | null; error: AiError | null }> {
    const s = this.read();
    if (!s.key && s.provider !== "other") return { list: [], short: [], auto: null, error: null };
    try {
      const { status, data } = await this.call(s, s.provider === "claude" ? "/models?limit=1000" : "/models");
      if (status !== 200) this.fail(Ai.why(status) === "model" ? "refused" : Ai.why(status), String(status));
      const all = (Array.isArray(data.data) ? data.data as Record<string, unknown>[] : []).filter((m) => typeof m.id === "string").map((m) => ({ id: String(m.id).replace(/^models\//, ""), at: typeof m.created === "number" ? m.created : Date.parse(String(m.created_at ?? "")) / 1000 || 0 }));
      this.chosen = pickModel(all, PLACES[s.provider].small) ?? "";
      if (s.error) this.write({ ...this.read(), error: null });
      const talks = all.filter((m) => s.provider === "other" || !OTHER_JOB.test(m.id));
      return { list: talks.map((m) => m.id), short: s.provider === "other" ? talks.map((m) => m.id).slice(0, 12) : shortList(talks), auto: this.chosen || null, error: null };
    } catch (e) {
      if (!(e instanceof AiFailure)) throw e;
      if (e.code === "net") {
        const now = this.read();
        if (now.error !== "net") this.write({ ...now, error: "net" });
      }
      return { list: [], short: [], auto: null, error: e.code };
    }
  }

  /** One exchange; the text of its answer. Throws AiFailure, whose code the settings page explains. */
  async talk(system: string, messages: Message[], way: Way = {}): Promise<string> {
    const s = this.read(), model = s.model || this.chosen || ((await this.models()), this.chosen);
    if (!model) this.fail(this.read().error ?? "model");
    const out = s.provider === "claude" ? await this.claude(s, model, system, messages, way) : await this.chat(s, model, system, messages, way);
    const now = this.read();
    now.used.input += out.input;
    now.used.output += out.output;
    now.error = null;
    this.write(now);
    if (!out.text.trim()) this.fail("empty");
    return out.text.trim();
  }
  private async claude(s: Kept, model: string, system: string, messages: Message[], way: Way) {
    const { status, data } = await this.call(s, "/messages", { model, max_tokens: way.room ?? 1200, system, messages }, way).catch((e) => this.lost(e));
    if (status !== 200) this.fail(Ai.why(status), String(status));
    const u = (data.usage ?? {}) as Record<string, number>, blocks = Array.isArray(data.content) ? data.content as { type: string; text?: string }[] : [];
    return { text: blocks.filter((b) => b.type === "text").map((b) => b.text ?? "").join(""), input: u.input_tokens ?? 0, output: u.output_tokens ?? 0 };
  }
  private async chat(s: Kept, model: string, system: string, messages: Message[], way: Way) {
    const { limit } = PLACES[s.provider], other: Limit = limit === "max_tokens" ? "max_completion_tokens" : "max_tokens", id = `${s.provider} ${model}`;
    const all = [{ role: "system", content: system }, ...messages], room = way.room ?? 1200;
    // A model that thinks before it speaks must do it briefly; one that does not know the word refuses it.
    const forms = [{ [limit]: room, reasoning_effort: "low" }, { [limit]: room }, { [other]: room }, {}];
    for (let i = this.form.get(id) ?? 0; i < forms.length; i++) {
      const { status, data } = await this.call(s, "/chat/completions", { model, messages: all, ...forms[i] }, way).catch((e) => this.lost(e));
      if ((status === 400 || status === 422) && i < forms.length - 1) continue;
      if (status !== 200) this.fail(Ai.why(status), String(status));
      this.form.set(id, i);
      const u = (data.usage ?? {}) as Record<string, number>, c = (Array.isArray(data.choices) ? data.choices[0] : null) as { message?: { content?: unknown } } | null, t = c?.message?.content;
      // Some answer in pieces, their thoughts among them.
      const text = typeof t === "string" ? t : Array.isArray(t) ? (t as { type?: string; text?: string }[]).filter((x) => x.type === "text").map((x) => x.text ?? "").join("") : "";
      return { text: text.replace(/<think>[\s\S]*?<\/think>/g, ""), input: u.prompt_tokens ?? 0, output: u.completion_tokens ?? 0 };
    }
    return this.fail("refused");
  }
}
