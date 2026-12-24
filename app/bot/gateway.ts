// The line to Discord (1.9.3): the bot is online while it is open, and hears the reactions, the commands and who comes in.
// Built on Discord's Gateway, version 10: a beat at the pace it asks for, and after a cut it goes on where it stopped.
export const INTENTS = { guilds: 1 << 0, members: 1 << 1, reactions: 1 << 10, polls: 1 << 24 } as const;
export const GATEWAY = "wss://gateway.discord.gg";
export type LineState = "off" | "connecting" | "on" | "bad_token" | "members_off" | "unreachable";
export type Data = Record<string, unknown>;
type Frame = { op: number; d: unknown; s: number | null; t: string | null };

/** Codes after which coming back the same way would be refused again. */
const BAD_TOKEN = 4004, NOT_ALLOWED = 4014, HOPELESS = [4010, 4011, 4012, 4013];
/** What the line may not go on from: a number of its own beyond 1001 keeps the session alive for a while. */
const CUT = 4900, SLOW_MS = 5000, MOST_MS = 300_000;

export class Gateway {
  state: LineState = "off";
  private ws: WebSocket | null = null;
  private seq: number | null = null;
  private session: { id: string; url: string } | null = null;
  private beat: ReturnType<typeof setTimeout> | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private answered = true;
  private fails = 0;
  private shows: Data | null = null;

  constructor(private o: {
    token: string;
    intents: number;
    url?: string;
    onState: (s: LineState) => void;
    onEvent: (type: string, d: Data) => void;
    log: { info(m: string): void; warn(m: string, e?: unknown): void };
    /** For the tests: how long to wait before coming back. */
    retryMs?: number;
  }) {}

  private set(s: LineState) {
    if (s === this.state) return;
    this.state = s;
    this.o.onState(s);
  }

  start(): void {
    this.stop();
    this.connect();
  }

  private connect(): void {
    if (this.state !== "unreachable") this.set("connecting");
    const ws = this.ws = new WebSocket(`${this.session?.url ?? this.o.url ?? GATEWAY}/?v=10&encoding=json`);
    ws.onmessage = (e) => {
      if (this.ws !== ws) return;
      try {
        this.read(JSON.parse(String(e.data)) as Frame);
      } catch (x) {
        this.o.log.warn("discord: a message of the line could not be read", x);
      }
    };
    ws.onerror = () => {}; // onclose follows
    ws.onclose = (e) => {
      if (this.ws === ws) this.lost(e.code);
    };
  }

  private read(m: Frame): void {
    if (m.s !== null && m.s !== undefined) this.seq = m.s;
    if (m.op === 10) {
      this.answered = true;
      this.every(Number((m.d as Data).heartbeat_interval) || 41_250, true);
      const { token, intents } = this.o;
      if (this.session) this.send(6, { token, session_id: this.session.id, seq: this.seq });
      else this.send(2, { token, intents, properties: { os: "windows", browser: "SPLATS", device: "SPLATS" }, ...(this.shows ? { presence: this.shows } : {}) });
    } else if (m.op === 1) this.send(1, this.seq);
    else if (m.op === 11) this.answered = true;
    else if (m.op === 7) this.again(true);
    else if (m.op === 9) this.again(m.d === true);
    else if (m.op === 0 && m.t) {
      const d = (m.d ?? {}) as Data;
      if (m.t === "READY") this.session = { id: String(d.session_id), url: String(d.resume_gateway_url || this.o.url || GATEWAY) };
      if (m.t === "READY" || m.t === "RESUMED") {
        this.fails = 0;
        this.set("on");
      }
      this.o.onEvent(m.t, d);
    }
  }

  private send(op: number, d: unknown): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ op, d }));
  }
  private every(ms: number, first = false): void {
    if (this.beat !== null) clearTimeout(this.beat);
    this.beat = setTimeout(() => {
      // Discord did not answer the last beat: the line is dead even if nobody closed it.
      if (!this.answered) return this.again(true);
      this.answered = false;
      this.send(1, this.seq);
      this.every(ms);
    }, first ? ms * Math.random() : ms);
  }

  /** Closes the line and comes back; `resume`: what was missed is told again. */
  private again(resume: boolean): void {
    const ws = this.ws;
    this.ws = null;
    if (ws && ws.readyState <= WebSocket.OPEN) ws.close(CUT);
    this.lost(resume ? 0 : -1);
  }
  private lost(code: number): void {
    this.ws = null;
    if (this.beat !== null) clearTimeout(this.beat);
    this.beat = null;
    if (code === BAD_TOKEN) return this.end("bad_token");
    if (code === NOT_ALLOWED) return this.end("members_off");
    if (HOPELESS.includes(code)) {
      this.o.log.warn(`discord: the line was refused (${code})`);
      return this.end("unreachable");
    }
    // 4007, 4009: the session is over; -1: Discord does not know it any more.
    if (code === -1 || code === 4007 || code === 4009) this.session = null, this.seq = null;
    this.fails++;
    if (this.fails > 1) this.set("unreachable");
    // A session that cannot be taken up again after a few tries is begun anew.
    if (this.fails > 3) this.session = null, this.seq = null;
    const wait = this.o.retryMs ?? Math.min(MOST_MS, SLOW_MS * 2 ** Math.max(0, this.fails - 2)) * (0.8 + Math.random() * 0.4);
    this.retry = setTimeout(() => this.connect(), code === 0 && this.fails === 1 ? this.o.retryMs ?? 500 : wait);
  }
  private end(s: LineState): void {
    this.session = null;
    this.seq = null;
    this.set(s);
  }

  /** The line under the bot's name. Null: nothing. */
  presence(text: string | null): void {
    const next = { since: null, activities: text ? [{ name: "Custom Status", type: 4, state: text.slice(0, 128) }] : [], status: "online", afk: false };
    if (JSON.stringify(next) === JSON.stringify(this.shows)) return;
    this.shows = next;
    if (this.state === "on") this.send(3, next);
  }

  stop(): void {
    for (const t of [this.beat, this.retry]) if (t !== null) clearTimeout(t);
    this.beat = this.retry = null;
    const ws = this.ws;
    this.ws = null;
    this.session = null;
    this.seq = null;
    this.fails = 0;
    if (ws && ws.readyState <= WebSocket.OPEN) ws.close(1000);
    this.set("off");
  }
}
