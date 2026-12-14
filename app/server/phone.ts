// Phone access (spec §4 bis): a second server on the local network, read-only, opened with a key.
// The first visit with ?k=<key> leaves an HttpOnly cookie; nothing can be changed from the phone.
import type { App } from "../app.ts";
import type { Repo } from "../db/repo.ts";
import { handle } from "./server.ts";

export const PHONE_PORT = 47322;
const COOKIE = "splats_k";
/** Routes the phone never gets: whole-data downloads and diagnostics. */
const BLOCKED = ["/api/backup", "/api/export.csv", "/api/diag"];

export type PhoneSettings = { enabled: boolean; key: string };

function newKey(): string {
  const a = "abcdefghjkmnpqrstuvwxyz23456789";
  return [...crypto.getRandomValues(new Uint8Array(10))].map((b) => a[b % a.length]).join("");
}

export function readPhone(repo: Repo): PhoneSettings {
  try {
    const v = JSON.parse(repo.getMeta("phone") ?? "{}");
    return { enabled: !!v.enabled, key: typeof v.key === "string" && v.key ? v.key : "" };
  } catch {
    return { enabled: false, key: "" };
  }
}

export function savePhone(repo: Repo, raw: { enabled?: boolean; newKey?: boolean }): PhoneSettings {
  const cur = readPhone(repo);
  const next = {
    enabled: raw.enabled === undefined ? cur.enabled : !!raw.enabled,
    key: raw.newKey || !cur.key ? newKey() : cur.key,
  };
  repo.setMeta("phone", JSON.stringify(next));
  return next;
}

/** IPv4 addresses of this PC on the local network, for the link to type on the phone. */
export function lanAddresses(): string[] {
  try {
    return Deno.networkInterfaces()
      .filter((i) => i.family === "IPv4" && !i.address.startsWith("127.") && !i.address.startsWith("169.254."))
      .map((i) => i.address);
  } catch {
    return [];
  }
}

const same = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
};

export function lanHandler(app: App, mainPort: number, settings: () => PhoneSettings) {
  return async (req: Request): Promise<Response> => {
    const ph = settings();
    if (!ph.enabled || !ph.key) return new Response("Not found", { status: 404 });
    const url = new URL(req.url);
    const k = url.searchParams.get("k");
    if (k !== null) {
      if (!same(k, ph.key)) return new Response("Bad key", { status: 401 });
      // SameSite=Lax (1.3.16): the link is often opened from another app (the camera reading the QR code), and Chrome
      // does not send a Strict cookie on the redirect that follows. Lax is enough: the phone can only read.
      return new Response(null, {
        status: 302,
        headers: { location: "/", "set-cookie": `${COOKIE}=${ph.key}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000` },
      });
    }
    const cookie = (req.headers.get("cookie") ?? "").split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) ?? "";
    if (!same(cookie, ph.key)) return new Response("Open the link shown in SPLATS > Settings > Phone.", { status: 401 });
    if (req.method !== "GET" && req.method !== "HEAD") return new Response(JSON.stringify({ code: "read_only" }), { status: 403 });
    if (BLOCKED.some((b) => url.pathname === b || url.pathname.startsWith(`${b}/`))) return new Response(JSON.stringify({ code: "read_only" }), { status: 403 });
    // Same answers as the PC app, seen as if asked locally (the host check is for other websites, not the phone).
    const local = new Request(`http://127.0.0.1:${mainPort}${url.pathname}${url.search}`, { headers: { host: `127.0.0.1:${mainPort}` } });
    const res = await handle(local, app, mainPort, { readOnly: true });
    return res;
  };
}

/** Starts or stops the phone server to match the settings. */
export class PhoneServer {
  private server: Deno.HttpServer | null = null;
  constructor(private app: App, private mainPort: number) {}
  get running() {
    return !!this.server;
  }
  async apply() {
    const ph = readPhone(this.app.repo);
    if (ph.enabled && !this.server) {
      try {
        this.server = Deno.serve({ hostname: "0.0.0.0", port: PHONE_PORT, onListen: () => {} }, lanHandler(this.app, this.mainPort, () => readPhone(this.app.repo)));
      } catch (e) {
        this.server = null;
        throw e;
      }
    } else if (!ph.enabled && this.server) await this.stop();
  }
  async stop() {
    const s = this.server;
    this.server = null;
    await s?.shutdown();
  }
}
