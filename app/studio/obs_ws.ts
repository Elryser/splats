// The link with OBS (1.6): its own remote control, obs-websocket 5, built into OBS since version 28. SPLATS connects
// only when the player asked for it, to this PC or to one of the local network, and comes back by itself when OBS
// restarts. What is asked of OBS: obs_actions.ts.

export type ObsConfig = { enabled: boolean; host: string; port: number; password: string };
export type ObsState = "off" | "connecting" | "on" | "bad_password" | "unreachable";
type Data = Record<string, unknown>;

export const OBS_PORT = 4455;
/** General, scenes, outputs and media events: what the studio follows. */
const EVENTS = (1 << 0) | (1 << 2) | (1 << 6) | (1 << 8);
const AUTH_FAILED = 4009;
const RETRY_MS = 5000, ANSWER_MS = 6000;

/** This PC, or an address of the local network (OBS on a second PC); never another site. */
const LOCAL = /^(localhost|127\.0\.0\.1|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/;

export function cleanObs(raw: Data, cur?: ObsConfig): ObsConfig {
  const host = String(raw.host ?? cur?.host ?? "127.0.0.1").trim(), port = Math.round(Number(raw.port ?? cur?.port ?? OBS_PORT));
  return {
    enabled: typeof raw.enabled === "boolean" ? raw.enabled : cur?.enabled ?? false,
    host: LOCAL.test(host) ? host : cur?.host ?? "127.0.0.1",
    port: port > 0 && port < 65536 ? port : cur?.port ?? OBS_PORT,
    password: typeof raw.password === "string" ? raw.password.slice(0, 200) : cur?.password ?? "",
  };
}

/** code: OBS's own refusal code; 0 when there is no link, or no answer. */
export class ObsError extends Error {
  constructor(public code: number, message: string) {
    super(message);
  }
}

const b64 = async (text: string) => btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))));
/** The password never travels: only this answer to OBS's challenge. */
export const obsAuth = async (password: string, salt: string, challenge: string) => await b64(await b64(password + salt) + challenge);

export class ObsLink {
  state: ObsState = "off";
  version: string | null = null;
  private cfg: ObsConfig | null = null;
  private ws: WebSocket | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private asked = new Map<string, { ok: (d: Data) => void; no: (e: ObsError) => void; timer: ReturnType<typeof setTimeout> }>();
  private waiting: { type: string; ok: (d: Data | null) => void }[] = [];
  private seq = 0;

  constructor(private o: { onState?: (s: ObsState) => void; onEvent?: (type: string, data: Data) => void; retryMs?: number } = {}) {}

  private set(s: ObsState) {
    if (s === this.state) return;
    this.state = s;
    this.o.onState?.(s);
  }

  configure(cfg: ObsConfig) {
    this.stop();
    this.cfg = cfg;
    if (cfg.enabled) this.connect();
  }

  private connect() {
    const cfg = this.cfg!;
    if (this.state !== "unreachable") this.set("connecting");
    const ws = this.ws = new WebSocket(`ws://${cfg.host}:${cfg.port}`);
    ws.onmessage = async (e) => {
      if (this.ws !== ws) return;
      let m: { op: number; d: Data };
      try {
        m = JSON.parse(String(e.data));
      } catch {
        return;
      }
      if (m.op === 0) {
        const a = m.d.authentication as { salt: string; challenge: string } | undefined;
        const authentication = a ? await obsAuth(cfg.password, a.salt, a.challenge) : undefined;
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ op: 1, d: { rpcVersion: 1, authentication, eventSubscriptions: EVENTS } }));
      } else if (m.op === 2) {
        this.set("on");
        this.request("GetVersion").then((v) => (this.version = String(v.obsVersion ?? "") || null)).catch(() => {});
      } else if (m.op === 5) this.event(String(m.d.eventType), (m.d.eventData ?? {}) as Data);
      else if (m.op === 7) this.answer(m.d);
    };
    ws.onerror = () => {}; // onclose follows
    ws.onclose = (e) => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.release();
      // A wrong password stays wrong: only a new one starts again.
      if (e.code === AUTH_FAILED) return this.set("bad_password");
      this.set("unreachable");
      this.timer = setTimeout(() => this.connect(), this.o.retryMs ?? RETRY_MS);
    };
  }

  private event(type: string, data: Data) {
    for (const w of this.waiting.filter((x) => x.type === type)) w.ok(data);
    this.waiting = this.waiting.filter((x) => x.type !== type);
    this.o.onEvent?.(type, data);
  }

  private answer(d: Data) {
    const id = String(d.requestId), a = this.asked.get(id), st = d.requestStatus as { result: boolean; code: number; comment?: string };
    if (!a) return;
    this.asked.delete(id);
    clearTimeout(a.timer);
    if (st.result) a.ok((d.responseData ?? {}) as Data);
    else a.no(new ObsError(st.code, st.comment || `OBS ${st.code}`));
  }

  /** Nobody waits for a link that is gone. */
  private release() {
    for (const a of this.asked.values()) {
      clearTimeout(a.timer);
      a.no(new ObsError(0, "not linked"));
    }
    this.asked.clear();
    for (const w of this.waiting) w.ok(null);
    this.waiting = [];
  }

  request(requestType: string, requestData: Data = {}): Promise<Data> {
    const ws = this.ws;
    if (!ws || this.state !== "on") return Promise.reject(new ObsError(0, "not linked"));
    const requestId = `s${++this.seq}`;
    return new Promise((ok, no) => {
      const timer = setTimeout(() => {
        this.asked.delete(requestId);
        no(new ObsError(0, `no answer to ${requestType}`));
      }, ANSWER_MS);
      this.asked.set(requestId, { ok, no, timer });
      ws.send(JSON.stringify({ op: 6, d: { requestType, requestId, requestData } }));
    });
  }

  /** The next event of that type; null when it does not come in time. */
  waitEvent(type: string, ms: number): Promise<Data | null> {
    return new Promise((ok) => {
      const w = { type, ok: (d: Data | null) => {
        clearTimeout(timer);
        ok(d);
      } };
      const timer = setTimeout(() => {
        this.waiting = this.waiting.filter((x) => x !== w);
        ok(null);
      }, ms);
      this.waiting.push(w);
    });
  }

  stop() {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    const ws = this.ws;
    this.ws = null;
    this.release();
    this.version = null;
    if (ws && ws.readyState <= WebSocket.OPEN) ws.close();
    this.set("off");
  }
}
