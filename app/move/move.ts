// From one PC to another (1.9.4). The new PC opens a door on the home network, for ten minutes, and shows a code: its address there and a
// secret. The old PC types it and sends its backup, sealed with a key made from both. A backup holds no token: the Nintendo account is
// connected again. Nothing goes through the Internet.
import type { App } from "../app.ts";
import { MAX_BACKUP_BYTES } from "../backup/backup.ts";
import { compareVersions } from "../update/version.ts";

export const MOVE_PORT = 47323;
const OPEN_MS = 10 * 60_000, TRIES = 5, CHUNK = 256 * 1024;
type Bytes = Uint8Array<ArrayBuffer>;

// ---- the code: 26 bits of address (which private network, then the PC on it), 24 bits of secret
const LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export function pack(ip: string, secret: number): string | null {
  const [a, b, c, d] = ip.split(".").map(Number), low = (b << 16) | (c << 8) | d;
  const net = a === 192 && b === 168 ? 0 : a === 10 ? 1 : a === 172 && b >= 16 && b < 32 ? 2 : a === 127 ? 3 : null;
  if (net === null) return null;
  let v = (BigInt(net) << 48n) | (BigInt(low >>> 0) << 24n) | BigInt(secret & 0xffffff), s = "";
  for (let i = 0; i < 10; i++, v >>= 5n) s = LETTERS[Number(v & 31n)] + s;
  return `${s.slice(0, 5)}-${s.slice(5)}`;
}
export function unpack(code: string): { ip: string; secret: number } | null {
  const s = code.toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  if (s.length !== 10 || [...s].some((x) => !LETTERS.includes(x))) return null;
  const v = [...s].reduce((n, x) => (n << 5n) | BigInt(LETTERS.indexOf(x)), 0n), low = Number((v >> 24n) & 0xffffffn);
  return { ip: [[192, 10, 172, 127][Number(v >> 48n)], low >> 16, (low >> 8) & 255, low & 255].join("."), secret: Number(v & 0xffffffn) };
}

/** This PC's addresses at home: not those of virtual machines and VPNs; the usual boxes first. */
export function homeAddresses(all = Deno.networkInterfaces()): string[] {
  const rank = (ip: string) => (ip.startsWith("192.168.") ? 0 : ip.startsWith("10.") ? 1 : 2);
  return all.filter((i) => i.family === "IPv4" && !i.address.startsWith("127.") && pack(i.address, 0) && !/vethernet|wsl|virtual|vbox|vmware|hyper-v|docker|tailscale|zerotier|hamachi|radmin|\btap\b|\btun|vpn/i.test(i.name))
    .map((i) => i.address).sort((a, b) => rank(a) - rank(b)).slice(0, 3);
}

// ---- the seal: a key both PCs make, that nobody listening can. Each shows the other it knows the code before anything of value leaves:
// someone standing between the two would have a few seconds to find a secret that is made slow to try.
const SLOW = 400_000, READY = "ready";
const te = new TextEncoder(), b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))), un64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const newPair = () => crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]) as Promise<CryptoKeyPair>;
async function keyOf(own: CryptoKeyPair, theirs: string, secret: number): Promise<CryptoKey> {
  const pub = await crypto.subtle.importKey("raw", un64(theirs), { name: "ECDH", namedCurve: "P-256" }, false, []), bits = await crypto.subtle.deriveBits({ name: "ECDH", public: pub }, own.privateKey, 256);
  const code = await crypto.subtle.importKey("raw", te.encode(`splats-move:${secret}`), "PBKDF2", false, ["deriveBits"]);
  const salt = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: bits, iterations: SLOW }, code, 256), base = await crypto.subtle.importKey("raw", bits, "HKDF", false, ["deriveKey"]);
  return await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt, info: te.encode("splats-move") }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
async function seal(key: CryptoKey, data: Bytes): Promise<Bytes> {
  const iv = crypto.getRandomValues(new Uint8Array(12)), box = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, data)), out = new Uint8Array(12 + box.length);
  out.set(iv);
  out.set(box, 12);
  return out;
}
const unseal = async (key: CryptoKey, box: Bytes): Promise<Bytes> => new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: box.subarray(0, 12) }, key, box.subarray(12)));

export type MoveError = "bad_code" | "wrong_code" | "not_found" | "update_first" | "too_many" | "too_big" | "port_in_use" | "no_network" | "closed" | "failed";
export type MoveState = { role: "to" | "from"; step: "waiting" | "packing" | "moving" | "restoring" | "done" | "failed"; codes?: string[]; until?: string; done: number; total: number; matches: number | null; error: MoveError | null };

export class Mover {
  private s: MoveState | null = null;
  private server: Deno.HttpServer | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private port: number;
  private version: string;
  constructor(private app: App, private o: { port?: number; addresses?: () => string[]; version?: string } = {}) {
    this.port = o.port ?? MOVE_PORT;
    this.version = o.version ?? app.version;
  }

  state(): MoveState | null {
    return this.s && { ...this.s };
  }

  private busy() {
    return !!this.s && ["packing", "moving", "restoring"].includes(this.s.step);
  }

  private shut() {
    clearTimeout(this.timer);
    const s = this.server;
    this.server = null;
    s?.shutdown().catch(() => {});
  }

  stop() {
    if (this.busy() && this.s!.step === "restoring") return;
    this.shut();
    this.s = null;
  }

  private fail(error: MoveError): MoveState {
    this.s = { ...this.s!, step: "failed", error };
    return this.state()!;
  }

  // ---- the new PC
  receive(): MoveState {
    if (this.busy()) return this.state()!;
    this.stop();
    const secret = crypto.getRandomValues(new Uint32Array(1))[0] & 0xffffff, codes = (this.o.addresses ?? homeAddresses)().map((ip) => pack(ip, secret)).filter((c): c is string => !!c);
    this.s = { role: "to", step: "waiting", codes, until: new Date(Date.now() + OPEN_MS).toISOString(), done: 0, total: 0, matches: null, error: null };
    if (!codes.length) return this.fail("no_network");
    const pair = newPair();
    let tries = 0;
    const answer = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
    try {
      this.server = Deno.serve({ hostname: "0.0.0.0", port: this.port, onListen: () => {} }, async (req) => {
        const path = new URL(req.url).pathname, own = await pair;
        if (req.method === "GET" && path === "/move/hello") return answer({ app: "SPLATS", v: this.version, pub: b64(await crypto.subtle.exportKey("raw", own.publicKey)) });
        if (req.method !== "POST" || this.s?.step !== "waiting") return answer({ code: "closed" }, 409);
        const key = await keyOf(own, req.headers.get("x-pub") ?? "", secret).catch(() => null), wrong = () => {
          if (++tries >= TRIES) {
            this.fail("too_many");
            setTimeout(() => this.shut(), 200);
          }
          return answer({ code: "wrong_code" }, 403);
        };
        if (!key) return wrong();
        if (path === "/move/check") return await unseal(key, new Uint8Array(await req.arrayBuffer())).then(async () => answer({ ok: b64(await seal(key, te.encode(READY))) }), wrong);
        if (path !== "/move/send") return answer({ code: "not_found" }, 404);
        const total = Number(req.headers.get("content-length") ?? req.headers.get("x-size") ?? 0);
        if (total > MAX_BACKUP_BYTES + 64) return answer({ code: "too_big" }, 413);
        this.s = { ...this.s!, step: "moving", done: 0, total };
        try {
          const parts: Bytes[] = [];
          for await (const c of req.body!) {
            parts.push(c as Bytes);
            if ((this.s.done += c.length) > MAX_BACKUP_BYTES + 64) throw new RangeError("too big");
          }
          const file = await unseal(key, new Uint8Array(await new Blob(parts).arrayBuffer()));
          this.s = { ...this.s, step: "restoring" };
          const r = await this.app.restore(file);
          this.s = { ...this.s, step: "done", matches: r.matches };
          return answer({ matches: r.matches });
        } catch (e) {
          this.app.log.warn("move: not received", e);
          this.fail("failed");
          return answer({ code: "failed" }, 500);
        } finally {
          setTimeout(() => this.shut(), 500);
        }
      });
    } catch (e) {
      return this.fail(e instanceof Deno.errors.AddrInUse ? "port_in_use" : "failed");
    }
    this.timer = setTimeout(() => {
      if (this.s?.step === "waiting") this.stop();
    }, OPEN_MS);
    return this.state()!;
  }

  // ---- the old PC
  async send(code: string): Promise<MoveState> {
    if (this.busy()) return this.state()!;
    this.stop();
    this.s = { role: "from", step: "packing", done: 0, total: 0, matches: null, error: null };
    const to = unpack(code), url = `http://${to?.ip}:${this.port}/move`;
    if (!to) return this.fail("bad_code");
    try {
      const hello = await fetch(`${url}/hello`, { signal: AbortSignal.timeout(6000) }).then((r) => r.json()).catch(() => null);
      if (hello?.app !== "SPLATS" || typeof hello.pub !== "string") return this.fail("not_found");
      // A backup of a newer SPLATS may hold what an older one cannot read.
      if (compareVersions(String(hello.v), this.version) < 0) return this.fail("update_first");
      const pair = await newPair(), key = await keyOf(pair, hello.pub, to.secret), headers = { "x-pub": b64(await crypto.subtle.exportKey("raw", pair.publicKey)) };
      const check = await fetch(`${url}/check`, { method: "POST", headers, body: await seal(key, te.encode("hello")), signal: AbortSignal.timeout(6000) });
      if (!check.ok) return this.fail((await check.json()).code === "wrong_code" ? "wrong_code" : "closed");
      if (await unseal(key, un64(String((await check.json()).ok))).then((b) => new TextDecoder().decode(b), () => "") !== READY) return this.fail("not_found");
      const box = await seal(key, await this.app.backup() as Bytes);
      if (box.length > MAX_BACKUP_BYTES) return this.fail("too_big");
      const s = this.s = { ...this.s!, step: "moving" as MoveState["step"], total: box.length };
      let at = 0;
      const body = new ReadableStream<Uint8Array>({
        pull(c) {
          if (at >= box.length) return c.close();
          c.enqueue(box.subarray(at, at += CHUNK));
          s.done = Math.min(at, box.length);
        },
      });
      const res = await fetch(`${url}/send`, { method: "POST", headers: { ...headers, "x-size": String(box.length) }, body }), r = await res.json().catch(() => null);
      if (!res.ok) return this.fail("failed");
      this.s = { ...s, step: "done", matches: Number(r?.matches) || 0 };
      return this.state()!;
    } catch (e) {
      this.app.log.warn("move: not sent", e);
      return this.fail("failed");
    }
  }
}
