// Asking Discord something in the name of the player's own bot (1.9.3). One request at a time, no faster than Discord
// allows; a refused token stops everything until there is a new one. The token is never written in the log, nor in an error.
import { USER_AGENT } from "../config.ts";

export const DISCORD_API = "https://discord.com/api/v10";
/** `net`: no network or Discord down; `busy`: asked to wait too long; `gone`: the channel, the message or the role is no longer there. */
export type BotErrorKind = "token" | "permission" | "gone" | "busy" | "net" | "refused";
export class BotError extends Error {
  constructor(readonly kind: BotErrorKind, readonly status: number, readonly code: number, message: string) {
    super(message);
  }
}
export type Picture = { name: string; bytes: Uint8Array };
type Send = (url: string, init: RequestInit) => Promise<Response>;

const TRIES = 3, WAIT_MS = 20_000, PATIENT_MS = 65_000;
/** Unknown channel, server, member, message, role... and a message whose channel is gone. */
const GONE = (code: number) => code >= 10_000 && code < 10_100;

export function kindOf(status: number, code: number): BotErrorKind {
  if (status === 401) return "token";
  if (status === 403) return "permission";
  if (status === 404 || GONE(code)) return "gone";
  if (status === 429) return "busy";
  return status >= 500 ? "net" : "refused";
}

export class Rest {
  /** Discord refused the token: nothing more is asked with it. */
  dead = false;
  private last: Promise<unknown> = Promise.resolve();
  private until = 0;
  constructor(private token: string, private o: { send?: Send; base?: string; sleep?: (ms: number) => Promise<void>; onDead?: () => void } = {}) {}

  private sleep = (ms: number) => (this.o.sleep ?? ((n: number) => new Promise<void>((ok) => setTimeout(ok, n))))(ms);

  /** `now`: does not wait for its turn; an answer to a command must leave within three seconds. */
  call<T = Record<string, unknown>>(method: string, path: string, body?: unknown, o: { files?: Picture[]; now?: boolean } = {}): Promise<T> {
    const go = () => this.once<T>(method, path, body, o);
    if (o.now) return go();
    const turn = this.last.then(go, go);
    this.last = turn.catch(() => {});
    return turn;
  }

  private async once<T>(method: string, path: string, body: unknown, o: { files?: Picture[]; now?: boolean }): Promise<T> {
    if (this.dead) throw new BotError("token", 401, 0, "the token was refused");
    for (let n = 1;; n++) {
      const early = this.until - Date.now();
      if (early > 0 && !o.now) await this.sleep(Math.min(early, PATIENT_MS));
      const headers: Record<string, string> = { authorization: `Bot ${this.token}`, "user-agent": `DiscordBot (https://github.com/Elryser/splats-releases, 1) ${USER_AGENT}` };
      let payload: BodyInit | undefined;
      if (o.files?.length) {
        const f = new FormData();
        f.set("payload_json", JSON.stringify({ ...(body as object), attachments: o.files.map((x, i) => ({ id: i, filename: x.name })) }));
        o.files.forEach((x, i) => f.set(`files[${i}]`, new Blob([x.bytes as Uint8Array<ArrayBuffer>]), x.name));
        payload = f;
      } else if (body !== undefined) {
        headers["content-type"] = "application/json";
        payload = JSON.stringify(body);
      }
      let r: Response;
      try {
        r = await (this.o.send ?? fetch)(`${this.o.base ?? DISCORD_API}${path}`, { method, headers, body: payload, redirect: "error", signal: AbortSignal.timeout(WAIT_MS) });
      } catch {
        // The reason may hold the address: only that it did not go through is kept.
        if (n < TRIES && !o.now) {
          await this.sleep(1500 * n);
          continue;
        }
        throw new BotError("net", 0, 0, `Discord could not be reached (${method} ${shape(path)})`);
      }
      const left = r.headers.get("x-ratelimit-remaining"), after = Number(r.headers.get("x-ratelimit-reset-after"));
      if (left === "0" && after > 0) this.until = Math.max(this.until, Date.now() + after * 1000);
      if (r.ok) {
        if (r.status === 204) return undefined as T;
        return await r.json() as T;
      }
      const e = await r.json().catch(() => ({})) as { code?: number; message?: string; retry_after?: number };
      const code = Number(e.code) || 0;
      if (r.status === 429) {
        const wait = Math.ceil((Number(e.retry_after) || Number(r.headers.get("retry-after")) || 1) * 1000) + 50;
        this.until = Math.max(this.until, Date.now() + wait);
        if (n < TRIES && wait <= PATIENT_MS && !o.now) continue;
      } else if (r.status >= 500 && n < TRIES && !o.now) {
        await this.sleep(1500 * n);
        continue;
      }
      const kind = kindOf(r.status, code);
      if (kind === "token") {
        this.dead = true;
        this.o.onDead?.();
      }
      throw new BotError(kind, r.status, code, `${method} ${shape(path)}: HTTP ${r.status}${code ? `, ${code}` : ""} ${String(e.message ?? "").slice(0, 160)}`.trim());
    }
  }
}

/** The address without its numbers nor the key of an answer: enough for the log. */
export const shape = (path: string) => path.replace(/\?.*$/, "").replace(/(interactions|webhooks)\/\d+\/[^/]+/, "$1/…").replace(/\d{6,}/g, "#").replace(/%[0-9A-F]{2}/g, "").slice(0, 90);
