// A Discord of its own, for the demo and the tests (1.9.3): one server, its channels, its roles, its members, and what the bot
// does there. Nothing leaves the PC.
type Row = Record<string, unknown>;
export type FakeMessage = { id: string; channel_id: string; content: string; embeds: Row[]; allowed_mentions: { users: string[]; roles: string[] }; files: string[]; edits: number; reactions: Map<string, Set<string>>; /** Its poll, and who chose what. */ poll: (Row & { over: boolean }) | null; votes: Map<number, Set<string>>; reply: string | null };
export const DEMO_TOKEN = "MTAwMDAwMDAwMDAwMDAwMDAx.GDemo1.demo-demo-demo-demo-demo-demo";
const ME = "100000000000000001", APP = "100000000000000002", SERVER = "200000000000000001", EVERYONE = SERVER;
const text = (id: number, name: string, more: Row = {}) => ({ id: `30000000000000000${id}`, name, type: 0, position: id, parent_id: null, permission_overwrites: [] as Row[], ...more });
/** View, send, embeds, files, history, reactions, commands: what everybody has in an ordinary server. */
const USUAL = String((1n << 10n) | (1n << 11n) | (1n << 14n) | (1n << 15n) | (1n << 16n) | (1n << 6n) | (1n << 31n));

export class FakeDiscord {
  readonly me = ME;
  readonly app = APP;
  readonly server = SERVER;
  token = DEMO_TOKEN;
  flags = 0;
  /** What the owner of the bot let SPLATS change on Discord's side. */
  editable = true;
  name = "Splat Team";
  channels = [text(1, "general"), text(2, "results"), text(3, "rotations"), text(4, "scrims"), text(5, "captain"), text(6, "news", { type: 5 }), { ...text(7, "Vocal"), type: 2 }];
  roles: { id: string; name: string; color: number; position: number; permissions: string; managed: boolean }[] = [
    { id: EVERYONE, name: "@everyone", color: 0, position: 0, permissions: USUAL, managed: false },
    { id: "400000000000000001", name: "Team", color: 0x22E0B0, position: 2, permissions: "0", managed: false },
    { id: "400000000000000002", name: "Support", color: 0xB49CFF, position: 3, permissions: "0", managed: false },
    { id: "400000000000000003", name: "Slayer", color: 0xFF8A4C, position: 4, permissions: "0", managed: false },
    { id: "400000000000000005", name: "SPLATS", color: 0xD6F53D, position: 8, permissions: String((1n << 28n) | (1n << 13n) | (1n << 44n) | (1n << 49n)), managed: true },
    { id: "400000000000000004", name: "Admin", color: 0xFF3B4E, position: 9, permissions: "8", managed: false },
  ];
  members = ["Kaito", "Mira", "Yuzu", "Nox", "Pip"].map((n, i) => ({ user: { id: `50000000000000000${i + 1}`, username: n.toLowerCase(), global_name: n, bot: false }, nick: null as string | null, roles: [] as string[], joined_at: "2026-11-02T18:00:00.000Z" }));
  messages = new Map<string, FakeMessage>();
  events = new Map<string, Row>();
  commands: Row[] = [];
  answers: { id: string; type: number; data: Row }[] = [];
  /** Requests received, "METHOD /path": for the tests. */
  calls: string[] = [];
  /** Answers one request otherwise: for the tests. */
  trip: ((method: string, path: string) => { status: number; data: Row; headers?: Record<string, string> } | null) | null = null;
  line: ((type: string, d: Row) => void) | null = null;
  private n = 0;
  private next = () => `7${String(++this.n).padStart(17, "0")}`;

  guild(): Row {
    const me = { user: { id: ME, username: "splats-bot", bot: true }, roles: ["400000000000000005"], joined_at: "2026-12-01T00:00:00.000Z" };
    return { id: SERVER, name: this.name, icon: null, owner_id: "500000000000000001", roles: this.roles, channels: this.channels, members: [me], member_count: this.members.length + 1 };
  }
  send = async (url: string, init: RequestInit): Promise<Response> => {
    const path = url.replace(/^https?:\/\/[^/]+(\/api\/v10)?/, ""), method = init.method ?? "GET";
    let body: Row = {}, files: string[] = [];
    if (init.body instanceof FormData) {
      body = JSON.parse(String(init.body.get("payload_json")));
      files = [...init.body.keys()].filter((k) => k.startsWith("files")).map((k) => (init.body as FormData).get(k) as File).map((f) => f.name);
    } else if (typeof init.body === "string") body = JSON.parse(init.body);
    const auth = new Headers(init.headers).get("authorization"), r = this.handle(method, path, body, files, auth);
    await Promise.resolve();
    return new Response(r.data === undefined ? null : JSON.stringify(r.data), { status: r.status, headers: { "content-type": "application/json", ...r.headers } });
  };
  handle(method: string, full: string, body: Row, files: string[] = [], auth: string | null = `Bot ${this.token}`): { status: number; data?: unknown; headers?: Record<string, string> } {
    const [path, query] = full.split("?"), q = new URLSearchParams(query), p = path.split("/").slice(1).map(decodeURIComponent), gone = (code: number) => ({ status: 404, data: { code, message: "Unknown" } });
    this.calls.push(`${method} ${path}`);
    const odd = this.trip?.(method, path);
    if (odd) return odd;
    if (p[0] !== "interactions" && p[0] !== "webhooks" && auth !== `Bot ${this.token}`) return { status: 401, data: { code: 0, message: "401: Unauthorized" } };
    if (path === "/users/@me") return { status: 200, data: { id: ME, username: "splats-bot" } };
    if (path === "/applications/@me") {
      if (method === "PATCH") {
        if (!this.editable) return { status: 403, data: { code: 50013, message: "Missing Permissions" } };
        this.flags = Number(body.flags) || 0;
      }
      return { status: 200, data: { id: APP, flags: this.flags } };
    }
    if (p[0] === "applications" && p[4] === "commands") return { status: 200, data: (this.commands = body as unknown as Row[]) };
    if (p[0] === "interactions") return this.answers.push({ id: p[1], type: Number(body.type), data: (body.data ?? {}) as Row }), { status: 204 };
    if (p[0] === "webhooks") return this.answers.push({ id: "@original", type: 0, data: body }), { status: 200, data: { id: this.next() } };
    if (p[0] === "guilds" && p[2] === "members") {
      if (p.length === 3) return { status: 200, data: this.members.filter((m) => m.user.id > (q.get("after") ?? "0")).slice(0, Number(q.get("limit")) || 1) };
      const m = this.members.find((x) => x.user.id === p[3]);
      if (!m) return gone(10007);
      if (p[4] === "roles") {
        m.roles = method === "PUT" ? [...new Set([...m.roles, p[5]])] : m.roles.filter((r) => r !== p[5]);
        return { status: 204 };
      }
      return { status: 200, data: m };
    }
    if (p[0] === "guilds" && p[2] === "scheduled-events") {
      const id = p[3] ?? this.next();
      if (p[3] && !this.events.has(id)) return gone(10070);
      if (method === "DELETE") return this.events.delete(id), { status: 204 };
      this.events.set(id, { ...this.events.get(id), ...body, id });
      return { status: 200, data: this.events.get(id) };
    }
    if (p[0] === "channels") {
      const c = this.channels.find((x) => x.id === p[1]);
      if (!c) return gone(10003);
      if (p.length === 3 && method === "POST") {
        const m: FakeMessage = { id: this.next(), channel_id: c.id, content: String(body.content ?? ""), embeds: (body.embeds ?? []) as Row[], allowed_mentions: body.allowed_mentions as FakeMessage["allowed_mentions"], files, edits: 0, reactions: new Map(), votes: new Map(), reply: (body.message_reference as { message_id?: string } | undefined)?.message_id ?? null, poll: null };
        if (body.poll) {
          const x = body.poll as { answers: Row[]; duration: number };
          if (!x.answers?.length || x.answers.length > 10 || !(x.duration >= 1 && x.duration <= 768)) return { status: 400, data: { code: 50035, message: "Invalid Form Body" } };
          m.poll = { ...x, answers: x.answers.map((a, i) => ({ ...a, answer_id: i + 1 })), over: false };
        }
        if (!m.content && !m.embeds.length && !m.poll) return { status: 400, data: { code: 50006, message: "Cannot send an empty message" } };
        this.messages.set(m.id, m);
        return { status: 200, data: { id: m.id, ...(m.poll ? { poll: m.poll } : {}) } };
      }
      const m = this.messages.get(p[3]);
      if (!m) return gone(10008);
      if (p[2] === "polls") {
        if (!m.poll) return gone(10008);
        if (p[4] === "expire") return m.poll.over = true, { status: 200, data: { id: m.id } };
        const l = [...m.votes.get(Number(p[5])) ?? []].sort().filter((u) => u > (q.get("after") ?? "")).slice(0, Number(q.get("limit")) || 25);
        return { status: 200, data: { users: l.map((u) => this.members.find((x) => x.user.id === u)!.user) } };
      }
      if (p[4] === "reactions") {
        const s = m.reactions.get(p[5]) ?? new Set<string>();
        if (method === "GET") return { status: 200, data: [...s].sort().filter((u) => u > (q.get("after") ?? "")).slice(0, Number(q.get("limit")) || 25).map((u) => this.members.find((x) => x.user.id === u)?.user ?? { id: u, username: "splats-bot" }) };
        const who = p[6] === "@me" ? ME : p[6];
        if (method === "PUT") s.add(who);
        else s.delete(who);
        m.reactions.set(p[5], s);
        return { status: 204 };
      }
      if (method === "DELETE") return this.messages.delete(m.id), { status: 204 };
      Object.assign(m, { content: String(body.content ?? m.content), embeds: body.embeds ?? m.embeds, allowed_mentions: body.allowed_mentions, files, edits: m.edits + 1 });
      return { status: 200, data: { id: m.id } };
    }
    return gone(0);
  }

  // ---------------------------------------------------------------- what the members do

  /** A member's reaction, put or taken off; `offline`: while nobody is there to be told. */
  react(user: string, message: string, emoji: string, on = true, offline = false): void {
    const m = this.messages.get(message)!, s = m.reactions.get(emoji) ?? new Set<string>();
    if (on) s.add(user);
    else s.delete(user);
    m.reactions.set(emoji, s);
    const [name, id] = emoji.split(":"), member = this.members.find((x) => x.user.id === user);
    if (!offline) this.line?.(on ? "MESSAGE_REACTION_ADD" : "MESSAGE_REACTION_REMOVE", { user_id: user, channel_id: m.channel_id, message_id: message, guild_id: SERVER, emoji: { id: id ?? null, name }, ...(on ? { member } : {}) });
  }
  /** A member's vote in a poll. */
  vote(user: string, message: string, answer: number, on = true, offline = false): void {
    const m = this.messages.get(message)!, s = m.votes.get(answer) ?? new Set<string>();
    if (on) s.add(user);
    else s.delete(user);
    m.votes.set(answer, s);
    if (!offline) this.line?.(on ? "MESSAGE_POLL_VOTE_ADD" : "MESSAGE_POLL_VOTE_REMOVE", { user_id: user, channel_id: m.channel_id, message_id: message, guild_id: SERVER, answer_id: answer });
  }
  join(name: string, joined = new Date(), offline = false): string {
    const m = { user: { id: `50000000000000000${this.members.length + 1}`, username: name.toLowerCase(), global_name: name, bot: false }, nick: null, roles: [] as string[], joined_at: joined.toISOString() };
    this.members.push(m);
    if (!offline) this.line?.("GUILD_MEMBER_ADD", { ...m, guild_id: SERVER });
    return m.user.id;
  }
  command(name: string, options: { name: string; value: string; focused?: boolean }[] = [], o: { type?: number; user?: string } = {}): string {
    const id = this.next();
    this.line?.("INTERACTION_CREATE", { id, token: `t${id}`, type: o.type ?? 2, guild_id: SERVER, member: this.members.find((x) => x.user.id === (o.user ?? this.members[0].user.id)), data: { name, options } });
    return id;
  }
}

/** The line of the demo: on as soon as it is opened, with the one server. */
export function fakeLine(d: FakeDiscord) {
  return (o: { token: string; intents: number; onState: (s: "off" | "connecting" | "on" | "bad_token" | "members_off") => void; onEvent: (type: string, x: Record<string, unknown>) => void }) => {
    const line = {
      state: "off" as "off" | "connecting" | "on",
      shows: null as string | null,
      start() {
        if (o.token !== d.token) return o.onState("bad_token");
        if (o.intents & 2 && !(d.flags & (1 << 15))) return o.onState("members_off");
        line.state = "on";
        d.line = o.onEvent;
        o.onState("on");
        o.onEvent("READY", { guilds: [{ id: d.server }], session_id: "s", user: { id: d.me } });
        o.onEvent("GUILD_CREATE", d.guild());
      },
      stop() {
        if (d.line === o.onEvent) d.line = null;
        line.state = "off";
      },
      presence(text: string | null) {
        line.shows = text;
      },
    };
    return line;
  };
}
