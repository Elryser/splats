// The player's own Discord bot (1.9.3). It lives in SPLATS: online while SPLATS runs, asleep with the PC. Its token is sealed
// on this PC. When it comes back it reads the reactions again, greets who came in and sends what is still worth sending.
import type { App } from "../app.ts";
import { buildSets, SET_GAP_MIN } from "../team/sets.ts";
import { setPayload } from "../team/team_api.ts";
import { lastWeekly } from "./when.ts";
import { type Channel, channelBits, type Can, inviteUrl, isText, missing, type Place, type Role, roleTrouble, serverBits } from "./access.ts";
import { definitions, lastReplays, map, nextScrim, rotationNow, session, stats, suggest, weapon } from "./commands.ts";
import { type Data, Gateway, INTENTS, type LineState } from "./gateway.ts";
import { type Ctx, ctxOf, fit, type Message, modeOf, plain, ruleOf, say, stamp, wire } from "./message.ts";
import { codeOf, type Feats, feats, noFeats, recap, rotationCall, rotations, sessionsFor, setResult, week } from "./publish.ts";
import { BotError, type Picture, Rest } from "./rest.ts";
import { type BotConfig, CAPTAIN_COMMANDS, type CaptainId, clean, cleanConfig, goodToken, inUse, type PollPlan, type RoleMenu, type ServerSettings, TIERS_FROM } from "./settings.ts";
import { forgetServers, type Line, type Poll, readRaw, readState, saveRaw, saveState, type Scrim, type ServerState } from "./state.ts";
import { ANSWERS, answer, answersOf, eventOf, newId, same, scrimCard, scrimName, scrimReminder, scrimShort, SCRIM_MS, sheet, TEAM } from "./team.ts";
import { bye, hello, menuCard, nextTime, own } from "./welcome.ts";
import { type Asked, askNow, due, isPast, lateOf, nudge, pollMessage, pollNews, pollNow, voters } from "./polls.ts";
import { daysFor, goesTo, hoursFor, listOf, ofMine, pickFrom, rosterName, rosterOf, runs, scrimOf, whenOf } from "./rosters.ts";
import { fmtTime } from "../ui/js/format.js";

export const BOT_META = "bot";
/** How long after its hour something is still worth sending: a message, a recap or a result, a scrim's codes. */
const LATE_H = 12, BACK_H = 48, CODES_H = 7 * 24, MIN = 60_000, HOUR = 3600_000, DAY = 24 * HOUR;
/** Answers come in bunches: the message is written again once it is quiet. */
const QUIET_MS = 1200;
const EPHEMERAL = 64, ASK_EVERY_MS = 2500;
/** GATEWAY_GUILD_MEMBERS and its form for small bots: whether Discord lets the bot see who comes in. */
const MEMBERS_FLAGS = (1 << 14) | (1 << 15), MEMBERS_LIMITED = 1 << 15;
export type BotState = "none" | "off" | LineState;
type Net = { send?: (url: string, init: RequestInit) => Promise<Response>; api?: string; gateway?: string; /** When Nintendo last gave the matches. */ synced?: () => number | null; line?: (o: ConstructorParameters<typeof Gateway>[0]) => Pick<Gateway, "start" | "stop" | "presence" | "state">; retryMs?: number };

export class Bot {
  state: BotState = "none";
  private rest: Rest | null = null;
  private line: Pick<Gateway, "start" | "stop" | "presence" | "state"> | null = null;
  readonly places = new Map<string, Place>();
  /** Whether Discord lets it see who comes in; null: not asked yet. */
  members: boolean | null = null;
  private quiet = new Map<string, { t: ReturnType<typeof setTimeout>; f: () => unknown }>();
  private busy: Promise<void> = Promise.resolve();
  private asked = new Map<string, number[]>();
  private pending = new Map<string, Feats>();
  private badges: string[] | null = null;
  private pages = new Set<(text: string) => void>();
  private n = 0;
  /** Since when it is there without a break, and the last time it looked around. */
  private woke = 0;
  private looked = 0;

  constructor(private app: App, private net: Net = {}, private now: () => Date = () => new Date()) {}

  /** Its clock, for the page. */
  today = () => this.now();

  // ---------------------------------------------------------------- what is kept

  config(): BotConfig {
    try {
      return cleanConfig(JSON.parse(this.app.repo.getMeta(BOT_META) ?? "{}"));
    } catch {
      return cleanConfig({});
    }
  }
  private keep(c: Partial<BotConfig>): BotConfig {
    const next = cleanConfig({ ...this.config(), ...c });
    this.app.repo.setMeta(BOT_META, JSON.stringify(next));
    return next;
  }
  settings = (server: string): ServerSettings => clean(readRaw(this.app.repo, server));
  /** The same, without what sleeps in solo. */
  private used = (server: string): ServerSettings => inUse(this.settings(server));
  private solo = (server: string) => this.settings(server).profile === "solo";
  saved = (server: string): ServerState => readState(this.app.repo, server);
  private put(server: string, f: (s: ServerState) => void): ServerState {
    const s = this.saved(server);
    f(s);
    saveState(this.app.repo, server, s);
    this.tell();
    return s;
  }
  private ctx = (server: string, set = this.used(server)): Ctx | null => ctxOf(this.app, set, this.now());

  // ---------------------------------------------------------------- the pages that follow it

  /** Told to the open pages: only that something changed. */
  tell(): void {
    this.n++;
    for (const p of this.pages) p(`data: ${this.n}\n\n`);
  }
  stream(): Response {
    let send: (text: string) => void;
    const enc = new TextEncoder(), pages = this.pages, n = this.n;
    let beat: ReturnType<typeof setInterval>;
    const body = new ReadableStream<Uint8Array>({
      start(ctl) {
        send = (text) => {
          try {
            ctl.enqueue(enc.encode(text));
          } catch { /* closed meanwhile */ }
        };
        pages.add(send);
        send(`data: ${n}\n\n`);
        beat = setInterval(() => send(": \n\n"), 25_000);
      },
      cancel() {
        pages.delete(send);
        clearInterval(beat);
      },
    });
    return new Response(body, { headers: { "content-type": "text/event-stream", "cache-control": "no-store" } });
  }

  // ---------------------------------------------------------------- on, off

  private set(s: BotState): void {
    if (s === this.state) return;
    this.state = s;
    this.app.log.info(`discord bot: ${s}`);
    this.tell();
  }
  /** Tries a token: Discord says whose it is. Kept only when it works. */
  async connect(raw: string): Promise<{ ok: true } | { ok: false; code: "shape" | "token" | "net" }> {
    const token = goodToken(raw);
    if (!token) return { ok: false, code: "shape" };
    // Only a try: refused, it says nothing about the token in use.
    const rest = new Rest(token, { send: this.net.send, base: this.net.api });
    try {
      const me = await rest.call<{ id: string; username: string }>("GET", "/users/@me"), it = await rest.call<{ id: string }>("GET", "/applications/@me");
      if (this.config().app !== it.id) this.app.log.info("discord bot: linked");
      this.keep({ token, on: true, app: it.id, user: me.id, name: me.username });
    } catch (e) {
      return { ok: false, code: e instanceof BotError && e.kind === "token" ? "token" : "net" };
    }
    await this.apply();
    return { ok: true };
  }
  /** The bot is taken out of SPLATS: its token and all it remembered. Its messages stay on Discord. */
  forget(): void {
    this.halt();
    forgetServers(this.app.repo);
    this.app.repo.deleteMeta(BOT_META);
    this.places.clear();
    this.members = null;
    this.set("none");
  }
  private asking = (token: string) => new Rest(token, { send: this.net.send, base: this.net.api, onDead: () => this.refused() });
  private refused(): void {
    this.line?.stop();
    this.line = null;
    if (this.rest) this.set("bad_token");
  }

  /** After a change of the settings, and at the start: online, or not. */
  async apply(): Promise<void> {
    const c = this.config();
    this.halt();
    if (!c.token) return this.set("none");
    if (!c.on) return this.set("off");
    this.rest = this.asking(c.token);
    this.set("connecting");
    await this.mayWatch();
    if (!this.rest || this.rest.dead) return;
    const o = {
      token: c.token, intents: INTENTS.guilds | INTENTS.reactions | INTENTS.polls | (this.members ? INTENTS.members : 0), url: this.net.gateway, retryMs: this.net.retryMs, log: this.app.log,
      onState: (s: LineState) => this.lined(s), onEvent: (t: string, d: Data) => this.event(t, d),
    };
    this.line = this.net.line ? this.net.line(o) : new Gateway(o);
    this.show();
    this.line.start();
  }
  /** Seeing who comes in must be allowed on Discord's side: SPLATS turns it on itself, for its own bot. */
  private async mayWatch(): Promise<void> {
    try {
      const it = await this.rest!.call<{ flags?: number }>("GET", "/applications/@me"), flags = Number(it.flags) || 0;
      this.members = !!(flags & MEMBERS_FLAGS);
      if (this.members) return;
      const after = await this.rest!.call<{ flags?: number }>("PATCH", "/applications/@me", { flags: flags | MEMBERS_LIMITED });
      this.members = !!((Number(after?.flags) || 0) & MEMBERS_FLAGS);
    } catch (e) {
      if (!(e instanceof BotError)) throw e;
      if (this.members === null) this.members = false;
      this.app.log.debug("discord bot: seeing who comes in could not be asked for", e);
    }
  }
  private lined(s: LineState): void {
    // Allowed a moment ago, refused now: it comes back without seeing who comes in.
    if (s === "members_off") {
      this.members = false;
      const line = this.line;
      Deno.unrefTimer(setTimeout(() => this.line === line && this.config().on && this.reopen(), 500));
      return;
    }
    this.set(s === "off" ? "off" : s);
  }
  private reopen(): void {
    const c = this.config();
    this.line?.stop();
    const o = { token: c.token, intents: INTENTS.guilds | INTENTS.reactions | INTENTS.polls, url: this.net.gateway, retryMs: this.net.retryMs, log: this.app.log, onState: (s: LineState) => this.lined(s), onEvent: (t: string, d: Data) => this.event(t, d) };
    this.line = this.net.line ? this.net.line(o) : new Gateway(o);
    this.line.start();
  }
  private halt(): void {
    this.line?.stop();
    this.line = null;
    this.rest = null;
    for (const x of this.quiet.values()) clearTimeout(x.t);
    this.quiet.clear();
  }
  stop(): void {
    this.seen();
    this.halt();
  }
  /** Which servers, and the last moment it was there: who comes in after that is greeted when it is back. */
  private seen(): void {
    if (this.state !== "on") return;
    const at = this.now().toISOString();
    for (const id of this.places.keys()) if (this.settings(id).welcome.on) saveState(this.app.repo, id, { ...this.saved(id), seen: at });
  }

  save(server: string, raw: unknown): ServerSettings {
    const was = this.settings(server), next = clean(raw, was), now = this.now().toISOString();
    // Which message is on Discord is known here, not by the page, whose copy may be older.
    for (const m of next.messages.list) {
      const old = was.messages.list.find((x) => x.id === m.id);
      m.message = old?.message ?? null, m.sentAt = old?.sentAt ?? null;
    }
    // A new roster takes over what already goes to its channel: its polls, its scrims.
    const fresh = next.rosters.list.filter((r) => r.channel && !was.rosters.list.some((x) => x.id === r.id)), heir = (ch: string) => fresh.find((r) => r.channel === ch)?.id ?? null;
    for (const p of next.polls.list) if (!goesTo(next, p)[0].roster && heir(p.channel)) p.rosters = [heir(p.channel)!];
    for (const m of next.roles.menus) m.message = was.roles.menus.find((x) => x.id === m.id && x.channel === m.channel)?.message ?? null;
    saveRaw(this.app.repo, server, next);
    this.put(server, (s) => {
      const before = inUse(was), after = inUse(next);
      for (const k of ["recap", "week", "results"] as const) if (after[k].on && (!before[k].on || !s.since[k])) s.since[k] = now;
      if (next.welcome.on && !was.welcome.on) s.seen = now;
      for (const x of [...s.scrims, ...s.polls]) if (!rosterOf(next, x.roster) && heir(x.channel)) x.roster = heir(x.channel);
      // Turned on, or its day changed: only the hours from now on count.
      const time = (p?: PollPlan) => JSON.stringify(p ? [p.on, p.every, p.day, p.date, p.hour, p.at] : null);
      for (const p of after.polls.list) if (p.on && time(p) !== time(before.polls.list.find((x) => x.id === p.id))) s.plans[p.id] = { armed: now, sent: s.plans[p.id]?.sent ?? null };
      for (const k of Object.keys(s.plans)) if (!next.polls.list.some((p) => p.id === k)) delete s.plans[k];
    });
    void this.queue(async () => {
      await this.sendCommands(server);
      await this.keepRotations(server, true);
    });
    return next;
  }
  saveBot(b: Record<string, unknown>): void {
    const was = this.config(), next = this.keep({ ...(typeof b.on === "boolean" ? { on: b.on } : {}), ...(typeof b.status === "string" ? { status: b.status as BotConfig["status"] } : {}), ...(typeof b.server === "string" ? { server: b.server } : {}) });
    if (next.on !== was.on) {
      this.seen();
      void this.apply();
    } else this.show();
    this.tell();
  }

  // ---------------------------------------------------------------- sending

  /** One thing after another: two parts never write the same message at once. */
  private queue(f: () => Promise<void>): Promise<void> {
    return this.busy = this.busy.then(f).catch((e) => {
      if (e instanceof BotError) this.app.log.warn(`discord bot: ${e.message}`);
      else this.app.log.warn("discord bot: something failed", e);
    });
  }
  /** For the tests: all that was begun is over. */
  async idle(): Promise<void> {
    for (let b = this.busy;; b = this.busy) {
      await b;
      if (b === this.busy) return;
    }
  }
  private async files(m: Message): Promise<Picture[]> {
    const out: Picture[] = [];
    for (const p of m.pics ?? []) {
      try {
        out.push({ name: p.name, bytes: await Deno.readFile(this.app.images.file(p.key)) });
      } catch { /* taken away meanwhile: the message goes without it */ }
    }
    return out;
  }
  private note(server: string, l: Omit<Line, "at">): void {
    // The same trouble at each try is told once.
    const last = l.ok ? null : this.saved(server).log.findLast((x) => x.what === l.what && x.channel === l.channel);
    if (last && !last.ok && last.why === l.why && this.fresh(last.at, 6)) return;
    this.put(server, (s) => void s.log.push({ at: this.now().toISOString(), ...l }));
  }
  /** Posts, or writes again the message `at`; the message's number, null when it could not. `quietly`: not in the journal. */
  private async post(server: string, what: string, channel: string, m: Message, at: string | null = null, quietly = false, only = false): Promise<string | null> {
    if (!this.rest || this.state !== "on" || !channel) return null;
    const ready = fit(m), files = await this.files(ready), body = wire(ready);
    try {
      let id = at;
      if (at) {
        try {
          await this.rest.call("PATCH", `/channels/${channel}/messages/${at}`, { ...body, attachments: [] }, { files });
        } catch (e) {
          if (!(e instanceof BotError) || e.kind !== "gone") throw e;
          if (only) return "";
          id = null; // taken away by somebody: a new one takes its place
        }
      }
      if (!id) id = String((await this.rest.call<{ id: string }>("POST", `/channels/${channel}/messages`, body, { files })).id);
      if (!quietly) this.note(server, { what, channel, ok: true });
      return id;
    } catch (e) {
      if (!(e instanceof BotError)) throw e;
      this.app.log.warn(`discord bot: ${what} not posted, ${e.message}`);
      this.note(server, { what, channel, ok: false, why: e.kind });
      return null;
    }
  }
  private async drop(channel: string, message: string): Promise<void> {
    await this.rest?.call("DELETE", `/channels/${channel}/messages/${message}`).catch(() => {});
  }
  private async react(channel: string, message: string, list: readonly string[]): Promise<void> {
    for (const e of list) await this.rest?.call("PUT", `/channels/${channel}/messages/${message}/reactions/${encodeURIComponent(e)}/@me`).catch((x) => x instanceof BotError ? this.app.log.warn(`discord bot: ${x.message}`) : Promise.reject(x));
  }
  /** Back after a break, the last matches may not be there yet: nothing is summed up before Nintendo has been asked, or for half an hour in vain. */
  private ready(): boolean {
    const now = this.now().getTime(), asked = this.net.synced?.();
    if (now - this.looked > 5 * MIN) this.woke = now - MIN; // asked for just before this look: that counts
    this.looked = now;
    return asked === undefined || (asked !== null && asked >= this.woke) || now - this.woke > 30 * MIN;
  }
  private fresh = (iso: string, h = LATE_H) => this.now().getTime() - Date.parse(iso) < h * HOUR;

  // ---------------------------------------------------------------- what happens in SPLATS

  /** The webhook of the settings keeps quiet while the bot posts the recaps itself. */
  recaps = () => this.state === "on" && [...this.places.keys()].some((id) => this.settings(id).recap.on);

  /** New matches: the session followed live. */
  onMatches(acc: string): void {
    if (this.state !== "on" || acc !== this.app.accountId) return;
    for (const id of this.places.keys()) void this.queue(() => this.keepSession(id));
    void this.queue(() => this.keepShown());
  }
  /** New records and achievements: together, once they are all known. */
  onFeats(acc: string, f: Partial<Feats>): void {
    if (this.state !== "on" || acc !== this.app.accountId) return;
    const p = this.pending.get(acc) ?? noFeats();
    this.pending.set(acc, { records: [...p.records, ...(f.records ?? [])], done: [...p.done, ...(f.done ?? [])], badges: [...p.badges, ...(f.badges ?? [])], streak: Math.max(p.streak, f.streak ?? 0), from: p.streak ? Math.min(p.from, f.from ?? p.from) : f.from ?? 0 });
    this.later("feats", () => this.queue(() => this.sendFeats(acc)), 4000);
  }
  private later(key: string, f: () => unknown, ms = QUIET_MS): void {
    const x = this.quiet.get(key);
    if (x) clearTimeout(x.t);
    this.quiet.set(key, { f, t: setTimeout(() => (this.quiet.delete(key), f()), ms) });
  }
  /** For the tests: what waited for quiet is done now. */
  async flush(): Promise<void> {
    await this.idle();
    for (const [k, x] of [...this.quiet]) {
      clearTimeout(x.t);
      this.quiet.delete(k);
      x.f();
    }
    await this.idle();
  }

  private async sendFeats(acc: string): Promise<void> {
    const all = this.pending.get(acc);
    this.pending.delete(acc);
    if (!all) return;
    for (const id of this.places.keys()) {
      const set = this.settings(id).feats, c = this.ctx(id);
      if (!set.on || !set.channel || !c) continue;
      const tiers = TIERS_FROM[set.tier];
      const m = feats(c, { records: set.records ? all.records : [], done: all.done.filter((x) => tiers.includes(x.tier)), badges: set.badges ? all.badges : [], streak: set.streak && Math.floor(all.streak / set.streak) > Math.floor(all.from / set.streak) ? all.streak : 0, from: 0 });
      if (m) await this.post(id, "feats", set.channel, m);
    }
  }

  private async keepSession(server: string): Promise<void> {
    const set = this.settings(server).recap, c = this.ctx(server);
    if (!set.on || !set.channel || !c) return;
    const { sessions, rows } = sessionsFor(c), st = this.saved(server), since = st.since.recap ?? "";
    const s = sessions[0];
    if (s?.current && set.live && s.start >= since && s.keys.length >= set.min) {
      const mine = st.live && (st.live.session === s.id || s.keys.some((k) => k.startsWith(st.live!.session))) ? st.live : null;
      const at = await this.post(server, "live", set.channel, recap(c, s, rows, true), mine?.channel === set.channel ? mine.message : null, !!mine);
      if (at) this.put(server, (x) => void (x.live = { session: s.id, channel: set.channel, message: at }));
    }
    // Over: the live message becomes the recap, however late, or a recap is posted.
    if (!this.ready()) return;
    const over = sessions.filter((x) => !x.current && x.start >= since && x.keys.length >= set.min), mine = over.find((x) => st.live && (st.live.session === x.id || x.keys.some((k) => k.startsWith(st.live!.session)))), late = over.filter((x) => this.fresh(x.end, BACK_H)).slice(0, 3);
    for (const o of (mine && !late.includes(mine) ? [...late, mine] : late).reverse()) {
      const key = `recap:${o.id}`, now = this.saved(server);
      if (now.done.includes(key)) continue;
      const mine = now.live && (now.live.session === o.id || o.keys.some((k) => k.startsWith(now.live!.session))) ? now.live : null;
      const at = await this.post(server, "recap", set.channel, recap(c, o, rows, false), mine?.channel === set.channel ? mine.message : null);
      if (at) this.put(server, (x) => (x.done.push(key), mine ? x.live = null : null));
      else break;
    }
  }

  private async keepRotations(server: string, again = false): Promise<void> {
    const set = this.settings(server).rotations, c = this.ctx(server), st = this.saved(server);
    if (!c || this.state !== "on") return;
    for (const p of st.pings.filter((x) => Date.parse(x.until) <= c.now.getTime())) {
      await this.drop(p.channel, p.message);
      this.put(server, (x) => void (x.pings = x.pings.filter((y) => y.key !== p.key)));
    }
    if (!set.on || !set.channel) return;
    await this.app.schedules.refresh().catch(() => {});
    const slots = this.app.schedules.all(c.now), m = rotations(c, slots, set);
    if (m.embeds?.length) {
      const hash = JSON.stringify(m.embeds), mine = st.rot?.channel === set.channel ? st.rot : null;
      if (hash !== mine?.hash || (again && !mine)) {
        const at = await this.post(server, "rotations", set.channel, m, mine?.message ?? null, !!mine);
        if (at) this.put(server, (x) => void (x.rot = { channel: set.channel, message: at, hash }));
      }
    }
    for (const s of slots) {
      const key = `${s.mode}:${s.rule}`, wait = Date.parse(s.start) - c.now.getTime(), k = `rot:${key}:${s.start}`;
      if (!set.alerts.includes(key) || wait > 10 * MIN || wait < -5 * MIN || this.saved(server).done.includes(k)) continue;
      const at = await this.post(server, "alert", set.channel, rotationCall(c, s));
      if (at) this.put(server, (x) => (x.done.push(k), x.pings.push({ key: k, channel: set.channel, message: at, until: s.end })));
    }
  }

  private async sendWeek(server: string): Promise<void> {
    const set = this.settings(server).week, c = this.ctx(server), since = this.saved(server).since.week ?? "";
    if (!set.on || !set.channel || !c || !this.ready()) return;
    const due = lastWeekly(c.now, set.day, set.hour), key = `week:${due.toISOString().slice(0, 10)}`;
    if (due.toISOString() < since || c.now.getTime() - due.getTime() > 2 * DAY || this.saved(server).done.includes(key)) return;
    if (sessionsFor(c).sessions[0]?.current) return; // after the session: asked again in a minute
    const m = week(c, due);
    if (!m || await this.post(server, "week", set.channel, m)) this.put(server, (x) => void x.done.push(key));
  }

  /** A set of private battles that is over: its result, and the scrim it was. */
  private async sendSets(server: string): Promise<void> {
    const set = this.used(server), c = this.ctx(server), st = this.saved(server);
    // Still waiting for its set, even when its hour has passed: the PC may have been off.
    const waits = (s: Scrim) => s.status === "planned" || (s.status === "done" && !s.set && this.fresh(s.at, CODES_H));
    if (!c || this.solo(server) || !this.ready() || (!set.results.on && !st.scrims.some(waits))) return;
    const { repo } = this.app, since = st.since.results ?? "", rows = repo.teamRows({ accountId: c.acc, modes: ["private"], from: new Date(c.now.getTime() - CODES_H * HOUR).toISOString() });
    for (const s of buildSets(rows)) {
      const key = `set:${s.id}`, over = c.now.getTime() - Date.parse(s.end) > SET_GAP_MIN * MIN;
      const near = this.saved(server).scrims.filter((x) => waits(x) && Math.abs(Date.parse(s.start) - Date.parse(x.at)) < SCRIM_MS && s.matches.length >= 2), fresh = this.fresh(s.end, BACK_H);
      if (!over || (!fresh && !near.length) || this.saved(server).done.includes(key)) continue;
      const it = setPayload(repo, c.acc, s.id, c.loc);
      if (!it) continue;
      // Two rosters may play the same evening: only one of them played this one.
      const scrim = scrimOf(near, { start: s.start, team: it.team?.id ?? null, opp: it.opponent.id, name: it.opponent.name }, set);
      const name = it.opponent.name ?? scrim?.vs ?? null;
      const post = fresh && set.results.on && set.results.channel && s.start >= since && s.matches.length >= set.results.min;
      const keys = it.matches.map((m) => m.key), codes = this.codes(c, keys), at = post ? await this.post(server, "results", set.results.channel, setResult(c, it, name || null, this.whose(set, it.team?.id, scrim))) : null;
      if (post && !at) return;
      this.put(server, (x) => (x.done.push(key), at ? x.sets.push({ id: s.id, keys, channel: set.results.channel, message: at, codes, at: s.end }) : null));
      if (scrim) await this.endScrim(server, scrim.id, { a: s.wins, b: s.losses }, { id: s.id, keys, codes, at: s.end });
    }
  }
  /** Whose result it is: its scrim's roster, else the one SPLATS knows by this team. */
  private whose = (set: ServerSettings, team: number | undefined, s?: Scrim | null): string => rosterName(set, s?.roster ?? set.rosters.list.find((r) => team != null && r.team === team)?.id);
  /** The replay codes of these matches as they are now, to know when one comes. */
  private codes = (c: Ctx, keys: string[]): string => (c.set.results.codes ? keys.map((k) => {
    const m = this.app.repo.getMatch(c.acc, k);
    return m ? codeOf(c, m)?.code ?? "" : "";
  }).join() : "");
  /** A code only exists once the replay is put online from the game, after the set: it then joins the set's messages, for a week. */
  private async keepCodes(server: string): Promise<void> {
    const c = this.ctx(server), st = this.saved(server);
    if (!c || this.solo(server)) return;
    let told = false;
    for (const s of st.sets.filter((x) => c.set.results.on && this.fresh(x.at, CODES_H))) {
      const codes = this.codes(c, s.keys), it = codes === s.codes ? null : setPayload(this.app.repo, c.acc, s.id, c.loc);
      if (!it) continue;
      const scrim = st.scrims.find((x) => x.set?.id === s.id), name = it.opponent.name ?? scrim?.vs, at = await this.post(server, "codes", s.channel, setResult(c, it, name || null, this.whose(c.set, it.team?.id, scrim)), s.message, !c.set.results.codes, true);
      if (at === null) continue;
      told = true;
      // Taken away by somebody: it is not put back for that.
      this.put(server, (x) => void (x.sets = x.sets.flatMap((y) => (y.id !== s.id ? [y] : at ? [{ ...y, codes }] : []))));
    }
    for (const s of st.scrims.filter((x) => x.status === "done" && x.message && x.set && this.fresh(x.set.at, CODES_H))) {
      const codes = this.codes(c, s.set!.keys);
      if (codes !== s.set!.codes && await this.post(server, "codes", s.channel, this.finished(c, s, st), s.message, told || !c.set.results.codes, true) !== null) this.put(server, (x) => x.scrims.filter((y) => y.id === s.id).forEach((y) => (y.set = { ...y.set!, codes })));
    }
  }
  /** A scrim that is over: with its maps and codes, unless the result just below has them. */
  private finished(c: Ctx, s: Scrim, st: ServerState): Message {
    return scrimCard(c, s, false, s.set && !st.sets.some((x) => x.id === s.set!.id && x.channel === s.channel) ? setPayload(this.app.repo, c.acc, s.set.id, c.loc) : null);
  }

  // ---------------------------------------------------------------- scrims and polls

  private async endScrim(server: string, id: string, result: Scrim["result"], set?: Scrim["set"]): Promise<void> {
    const first = this.saved(server).scrims.find((x) => x.id === id)?.status === "planned";
    const st = this.put(server, (x) => {
      const s = x.scrims.find((y) => y.id === id);
      if (s) Object.assign(s, { status: "done", result, set });
    }), s = st.scrims.find((x) => x.id === id), c = this.ctx(server);
    if (!s || !c) return;
    if (s.message) await this.post(server, "scrim", s.channel, this.finished(c, s, st), s.message, true);
    // The same evening next week.
    if (first && s.weekly && s.status === "done") {
      const at = new Date(s.at);
      while (at <= c.now) at.setDate(at.getDate() + 7);
      await this.addScrim(server, { ...s, at: at.toISOString() });
    }
  }
  private async addScrim(server: string, b: Pick<Scrim, "at" | "format" | "vs" | "opp" | "note" | "weekly" | "roster" | "by">): Promise<Scrim> {
    const set = this.settings(server), r = rosterOf(set, b.roster), s: Scrim = { id: newId(), roster: r?.id ?? null, ...(b.by ? { by: b.by } : {}), at: b.at, format: b.format, vs: b.vs, opp: b.opp, note: b.note, weekly: b.weekly, channel: r?.channel || set.scrims.channel, message: null, event: null, yes: [], maybe: [], no: [], told: [], status: "planned", result: null };
    this.put(server, (x) => void x.scrims.push(s));
    await this.showScrim(server, s.id, true);
    return s;
  }
  /** Its message, its reactions, its event. */
  private async showScrim(server: string, id: string, call = false): Promise<void> {
    const c = this.ctx(server), get = () => this.saved(server).scrims.find((x) => x.id === id), s = get(), set = this.settings(server).scrims;
    if (!c || !s) return;
    const at = await this.post(server, "scrim", s.channel, scrimCard(c, s, call && !s.message), s.message, !!s.message), place = this.places.get(server);
    if (at && at !== s.message) {
      this.put(server, (x) => x.scrims.filter((y) => y.id === id).forEach((y) => (y.message = at)));
      await this.react(s.channel, at, ANSWERS);
    }
    if (!set.event && !s.event) return;
    if (place && missing(serverBits(place), ["events"]).length) return;
    try {
      if (s.event && s.status !== "planned") {
        if (s.status === "cancelled") await this.rest?.call("DELETE", `/guilds/${server}/scheduled-events/${s.event}`);
        this.put(server, (x) => x.scrims.filter((y) => y.id === id).forEach((y) => (y.event = null)));
      } else if (s.event) await this.rest?.call("PATCH", `/guilds/${server}/scheduled-events/${s.event}`, eventOf(c, s));
      else if (s.status === "planned" && Date.parse(s.at) > c.now.getTime()) {
        const e = await this.rest?.call<{ id: string }>("POST", `/guilds/${server}/scheduled-events`, eventOf(c, s));
        if (e) this.put(server, (x) => x.scrims.filter((y) => y.id === id).forEach((y) => (y.event = e.id)));
      }
    } catch (e) {
      if (!(e instanceof BotError)) throw e;
      this.note(server, { what: "event", channel: "", ok: false, why: e.kind });
      if (e.kind === "gone") this.put(server, (x) => x.scrims.filter((y) => y.id === id).forEach((y) => (y.event = null)));
    }
  }
  /** From the page: a new scrim, a change, the end of one. */
  async scrim(server: string, b: Record<string, unknown>): Promise<"ok" | "bad_date" | "bad_score" | "no_channel" | "not_found" | "solo"> {
    if (this.solo(server)) return "solo";
    const all = this.settings(server), text = (k: string, n: number, d: string) => (typeof b[k] === "string" ? (b[k] as string).trim().slice(0, n) : d);
    const id = typeof b.id === "string" ? b.id : "", cur = id ? this.saved(server).scrims.find((x) => x.id === id) : null;
    if (id && !cur) return "not_found";
    if (b.cancel && cur) {
      this.put(server, (x) => x.scrims.filter((y) => y.id === id).forEach((y) => (y.status = "cancelled", y.weekly = false)));
      await this.queue(() => this.showScrim(server, id));
      return "ok";
    }
    if (cur && b.score && typeof b.score === "object") {
      // Played without the one who has SPLATS: its score is given by hand.
      const { a, b: z } = b.score as { a?: unknown; b?: unknown }, n = [a, z].map(Number);
      if (!n.every((x) => Number.isInteger(x) && x >= 0 && x < 100)) return "bad_score";
      await this.queue(() => this.endScrim(server, id, { a: n[0], b: n[1] }, cur.set));
      return "ok";
    }
    if (b.forget && cur) {
      this.put(server, (x) => void (x.scrims = x.scrims.filter((y) => y.id !== id)));
      return "ok";
    }
    const at = Date.parse(String(b.at ?? cur?.at ?? ""));
    if (!Number.isFinite(at) || at < this.now().getTime() - HOUR || at > this.now().getTime() + 180 * DAY) return "bad_date";
    // With a single roster, there is nothing to choose.
    const roster = rosterOf(all, cur ? cur.roster : typeof b.roster === "string" ? b.roster : null) ?? (!cur && all.rosters.list.length === 1 ? all.rosters.list[0] : null);
    if (!(roster?.channel || all.scrims.channel)) return "no_channel";
    const v = { at: new Date(at).toISOString(), format: text("format", 30, cur?.format ?? ""), vs: text("vs", 60, cur?.vs ?? ""), opp: b.opp === undefined ? cur?.opp ?? null : typeof b.opp === "string" && b.opp ? b.opp.slice(0, 80) : null, note: text("note", 300, cur?.note ?? ""), weekly: typeof b.weekly === "boolean" ? b.weekly : cur?.weekly ?? false };
    if (cur) {
      // Moved: the reminders are for the new hour.
      this.put(server, (x) => x.scrims.filter((y) => y.id === id).forEach((y) => Object.assign(y, v, v.at !== y.at ? { told: [] } : {})));
      await this.queue(() => this.showScrim(server, id));
    } else await this.queue(async () => void await this.addScrim(server, { ...v, roster: roster?.id, ...(typeof b.by === "string" && b.by ? { by: b.by.slice(0, 60) } : {}) }));
    return "ok";
  }
  private async callScrims(server: string): Promise<void> {
    const set = this.settings(server).scrims, c = this.ctx(server);
    if (!c || this.solo(server)) return;
    for (const s of this.saved(server).scrims.filter((x) => x.status === "planned")) {
      const left = Date.parse(s.at) - c.now.getTime(), told = (k: string) => this.put(server, (x) => x.scrims.filter((y) => y.id === s.id).forEach((y) => y.told.push(k)));
      if (left < -SCRIM_MS - SET_GAP_MIN * MIN) {
        if (!this.ready()) continue;
        await this.endScrim(server, s.id, null);
        continue;
      }
      if (left <= 0) continue;
      // The nearest reminder that is due; the ones before it are then of no use.
      const due = set.remind.filter((m) => left <= m * MIN && !s.told.includes(`r${m}`));
      if (due.length && s.yes.length + s.maybe.length) {
        for (const m of due) told(`r${m}`);
        await this.post(server, "remind", s.channel, scrimReminder(c, s));
      }
      if (set.short && left <= DAY && left > 2 * HOUR && s.yes.length < TEAM && !s.told.includes("short") && !due.length) {
        told("short");
        await this.post(server, "short", s.channel, scrimShort(c, s));
      }
      const m = set.sheet && left <= DAY && !s.told.includes("sheet") ? sheet(c, s) : null;
      if (m) {
        told("sheet");
        await this.post(server, "sheet", set.sheet, m);
      }
    }
  }

  /** From the page: a poll sent now, or ended before its time. `roster`: to this one only. */
  async poll(server: string, id: string, what: "send" | "close" | "forget", roster: string | null = null): Promise<"ok" | "no_channel" | "empty" | "not_found" | "failed" | "solo"> {
    if (this.solo(server)) return "solo";
    if (what === "send") {
      const set = this.settings(server), p = set.polls.list.find((x) => x.id === id);
      if (!p) return "not_found";
      if (!goesTo(set, p).some((x) => x.channel && (!roster || x.roster === roster))) return "no_channel";
      let r: "ok" | "empty" | "failed" = "failed";
      await this.queue(async () => void (r = await this.openPoll(server, p, roster)));
      return r;
    }
    const p = this.saved(server).polls.find((x) => x.id === id);
    if (!p) return "not_found";
    if (what === "forget") return this.forgetPolls(server, (x) => x.id === id), "ok";
    await this.queue(async () => {
      await this.rest?.call("POST", `/channels/${p.channel}/polls/${p.message}/expire`).catch((e) => e instanceof BotError ? null : Promise.reject(e));
      await this.endPoll(server, id);
    });
    return "ok";
  }
  /** Their votes go, with the names nothing else needs. On Discord they stay. */
  private forgetPolls(server: string, gone: (p: Poll) => boolean): void {
    if (!this.saved(server).polls.some(gone)) return;
    this.put(server, (x) => {
      x.polls = x.polls.filter((p) => !gone(p));
      const there = new Set([...x.scrims.flatMap((s) => [...s.yes, ...s.maybe, ...s.no]), ...x.polls.flatMap(voters)]);
      x.people = Object.fromEntries(Object.entries(x.people).filter(([u]) => there.has(u)));
    });
  }
  private onPoll(server: string, id: string, f: (p: Poll) => void): Poll | undefined {
    return this.put(server, (x) => x.polls.filter((y) => y.id === id).forEach(f)).polls.find((x) => x.id === id);
  }
  /** To each of its rosters, or in its own channel. Sent once somewhere, it is sent. */
  private async openPoll(server: string, p: PollPlan, only: string | null = null): Promise<"ok" | "empty" | "failed"> {
    const c = this.ctx(server), to = goesTo(this.settings(server), p).filter((x) => x.channel && (!only || x.roster === only)), ask = c ? askNow(c, p) : null;
    if (!c || !this.rest || this.state !== "on") return "failed";
    if (!ask) return this.note(server, { what: "poll", channel: to[0]?.channel ?? "", ok: false, why: "empty" }), "empty";
    let sent = false;
    for (const x of to) sent = await this.sendPoll(server, c, { ...p, channel: x.channel, role: x.role }, ask, x.roster) || sent;
    if (sent) this.put(server, (x) => void (x.plans[p.id] = { armed: x.plans[p.id]?.armed ?? c.now.toISOString(), sent: c.now.toISOString() }));
    return sent ? "ok" : "failed";
  }
  private async sendPoll(server: string, c: Ctx, p: PollPlan, ask: Asked, roster: string | null): Promise<boolean> {
    const m = pollMessage(p, ask), send = async (x: Message) => await this.rest!.call<{ id: string; poll?: { answers?: { answer_id: number }[] } }>("POST", `/channels/${p.channel}/messages`, wire(fit(x)));
    let made: Awaited<ReturnType<typeof send>>;
    try {
      try {
        made = await send(m);
      } catch (e) {
        // Should Discord not want words beside a poll: the role is called just after it.
        if (!(e instanceof BotError) || e.kind !== "refused" || !m.content) throw e;
        made = await send({ poll: m.poll });
        await send({ content: m.content, ping: m.ping, reply: made.id }).catch(() => {});
      }
    } catch (e) {
      if (!(e instanceof BotError)) throw e;
      this.app.log.warn(`discord bot: poll not posted, ${e.message}`);
      return this.note(server, { what: "poll", channel: p.channel, ok: false, why: e.kind }), false;
    }
    this.note(server, { what: "poll", channel: p.channel, ok: true });
    const at = c.now.toISOString(), older = this.saved(server).polls.filter((x) => x.plan === p.id && (x.roster ?? null) === roster);
    this.put(server, (x) => {
      x.polls.push({
        id: newId(), plan: p.id, roster, name: p.name, kind: p.kind, question: ask.question, answers: ask.answers.map((a, i) => ({ n: made.poll?.answers?.[i]?.answer_id ?? i + 1, text: a.text, at: a.at })), multi: p.multi, channel: p.channel, message: String(made.id), role: p.role,
        need: p.need, nudge: p.nudge, at, until: new Date(c.now.getTime() + ask.hours * HOUR).toISOString(), votes: {}, closed: false, nudged: false, news: null, said: "",
      });
    });
    // The one before has had its time.
    for (const x of older.filter((y) => !y.closed)) {
      await this.rest!.call("POST", `/channels/${x.channel}/polls/${x.message}/expire`).catch((e) => e instanceof BotError ? null : Promise.reject(e));
    }
    if (older.length) this.forgetPolls(server, (x) => older.some((y) => y.id === x.id));
    return true;
  }
  private async keepPolls(server: string): Promise<void> {
    if (this.solo(server)) return;
    const now = this.now(), set = this.used(server);
    for (const p of set.polls.list.filter((x) => x.on && goesTo(set, x).some((y) => y.channel))) {
      const st = this.saved(server), x = st.plans[p.id], d = due(p, now, x?.sent ?? null), key = d ? `poll:${p.id}:${d.toISOString()}` : "";
      if (!d || !x || d.toISOString() < x.armed || st.done.includes(key)) continue;
      this.put(server, (y) => void y.done.push(key));
      if (now.getTime() - d.getTime() < lateOf(p)) await this.openPoll(server, p);
      else this.note(server, { what: "poll", channel: goesTo(set, p)[0].channel, ok: false, why: "late" });
    }
    for (const p of this.saved(server).polls.filter((x) => !x.closed)) {
      const left = Date.parse(p.until) - now.getTime();
      if (left <= 0) await this.endPoll(server, p.id);
      else if (p.nudge && !p.nudged && left <= p.nudge * HOUR) await this.callVoters(server, p);
    }
    this.forgetPolls(server, (p) => isPast(p, now));
  }
  /** Those of the role who have not voted. Discord only gives its members to a bot that may see who comes in. */
  private async callVoters(server: string, p: Poll): Promise<void> {
    const c = this.ctx(server), fresh = await this.readVotes(server, p) ?? p;
    this.onPoll(server, p.id, (y) => void (y.nudged = true));
    if (!c || !p.role || !this.members || fresh.closed) return;
    const there = voters(fresh), l = (await this.roster(server)).filter((m) => m.user && !m.user.bot && m.roles?.includes(p.role) && !there.includes(m.user.id)).map((m) => m.user!.id).slice(0, 40);
    if (l.length) await this.post(server, "nudge", p.channel, nudge(c, p, l));
  }
  private async endPoll(server: string, id: string): Promise<void> {
    const p = this.saved(server).polls.find((x) => x.id === id);
    if (!p || p.closed) return;
    await this.readVotes(server, p);
    const now = this.now().toISOString();
    this.onPoll(server, id, (y) => (y.closed = true, y.until = y.until < now ? y.until : now));
    await this.pollWord(server, id);
  }
  /** Who chose what, asked of Discord: at the start, at the end, and for the names of those who have just voted. */
  private async readVotes(server: string, p: Poll): Promise<Poll | null> {
    const votes: Poll["votes"] = {};
    try {
      for (const a of p.answers) {
        const l: string[] = [];
        for (let after = "";;) {
          const got = (await this.rest!.call<{ users: { id: string; username: string; global_name?: string | null }[] }>("GET", `/channels/${p.channel}/polls/${p.message}/answers/${a.n}?limit=100${after ? `&after=${after}` : ""}`)).users ?? [];
          l.push(...got.map((u) => u.id));
          this.meet(got);
          if (got.length < 100) break;
          after = got[got.length - 1].id;
        }
        // Those already there keep their place.
        votes[a.n] = [...(p.votes[a.n] ?? []).filter((u) => l.includes(u)), ...l.filter((u) => !(p.votes[a.n] ?? []).includes(u))];
      }
    } catch (e) {
      if (!(e instanceof BotError)) throw e;
      if (e.kind === "gone") this.onPoll(server, p.id, (y) => void (y.closed = true));
      else this.app.log.debug("discord bot: votes not read", e);
      return null;
    }
    this.put(server, (x) => void (x.people = { ...x.people, ...Object.fromEntries(Object.values(votes).flat().map((u) => [u, this.names.get(u) ?? x.people[u] ?? ""])) }));
    return this.onPoll(server, p.id, (y) => void (y.votes = votes)) ?? null;
  }
  /** The best evening, once there is one: said once, then kept up to date in the same message. */
  private async pollWord(server: string, id: string): Promise<void> {
    const c = this.ctx(server), p = this.saved(server).polls.find((x) => x.id === id), m = c && p ? pollNews(c, p) : null;
    if (!c || !p || (!m && !p.news)) return;
    const said = JSON.stringify(m), at = said === p.said ? null : m ? await this.post(server, "best", p.channel, p.news ? m : { ...m, reply: p.message }, p.news, !!p.news) : (await this.drop(p.channel, p.news!), "");
    if (at !== null) this.onPoll(server, id, (y) => (y.news = at || null, y.said = at ? said : ""));
  }
  private voted(server: string, d: Data, on: boolean): void {
    const p = this.saved(server).polls.find((x) => x.message === String(d.message_id) && !x.closed), user = String(d.user_id), n = Number(d.answer_id);
    if (!p || user === this.config().user) return;
    this.onPoll(server, p.id, (y) => void (y.votes[n] = on ? [...(y.votes[n] ?? []).filter((u) => u !== user), user] : (y.votes[n] ?? []).filter((u) => u !== user)));
    this.later(`p${p.id}`, () => this.queue(async () => {
      const x = this.saved(server).polls.find((y) => y.id === p.id);
      if (!x || x.closed) return;
      if (voters(x).some((u) => !this.nameOf(server, u))) await this.readVotes(server, x);
      await this.pollWord(server, x.id);
    }));
  }

  // ---------------------------------------------------------------- what happens on Discord

  private event(type: string, d: Data): void {
    if (type === "READY") {
      const ids = (d.guilds as { id: string }[] ?? []).map((g) => g.id);
      for (const id of [...this.places.keys()]) if (!ids.includes(id)) this.places.delete(id);
      return;
    }
    if (type === "RESUMED") return void this.queue(() => this.tick());
    const server = String(d.guild_id ?? d.id ?? "");
    if (type === "GUILD_CREATE") {
      if (d.unavailable) return;
      this.arrive(d);
      return void this.queue(() => this.back(server));
    }
    if (type === "GUILD_DELETE") {
      if (!d.unavailable) this.places.delete(server);
      return this.tell();
    }
    const p = this.places.get(server);
    if (type === "INTERACTION_CREATE") return void this.asks(d).catch((e) => this.app.log.warn("discord bot: a command was not answered", e));
    if (!p) return;
    if (type === "GUILD_UPDATE") Object.assign(p, { name: String(d.name ?? p.name), icon: (d.icon as string | null) ?? null, owner: String(d.owner_id ?? p.owner), roles: (d.roles as Role[]) ?? p.roles });
    else if (/^GUILD_ROLE_(CREATE|UPDATE)$/.test(type)) p.roles = [...p.roles.filter((r) => r.id !== (d.role as Role).id), d.role as Role];
    else if (type === "GUILD_ROLE_DELETE") p.roles = p.roles.filter((r) => r.id !== d.role_id);
    else if (/^CHANNEL_(CREATE|UPDATE)$/.test(type)) p.channels = [...p.channels.filter((c) => c.id !== d.id), d as unknown as Channel];
    else if (type === "CHANNEL_DELETE") p.channels = p.channels.filter((c) => c.id !== d.id);
    else if (type === "GUILD_MEMBER_UPDATE" && (d.user as { id: string })?.id === this.config().user) p.mine = (d.roles as string[]) ?? p.mine;
    else if (/^MESSAGE_REACTION_(ADD|REMOVE)$/.test(type)) return this.reacted(server, d, type.endsWith("ADD"));
    else if (/^MESSAGE_POLL_VOTE_(ADD|REMOVE)$/.test(type)) return this.voted(server, d, type.endsWith("ADD"));
    else if (type === "GUILD_MEMBER_ADD") {
      p.members++;
      return void this.queue(() => this.greet(server, [d]));
    } else if (type === "GUILD_MEMBER_REMOVE") {
      p.members--;
      return void this.queue(() => this.goodbye(server, d.user as Member["user"]));
    } else return;
    this.tell();
  }
  private arrive(d: Data): void {
    const id = String(d.id), me = this.config().user, own = (d.members as Member[] ?? []).find((m) => m.user?.id === me);
    this.places.set(id, { id, name: String(d.name ?? ""), icon: (d.icon as string | null) ?? null, owner: String(d.owner_id ?? ""), roles: (d.roles as Role[]) ?? [], channels: (d.channels as Channel[]) ?? [], mine: own?.roles ?? [], members: Number(d.member_count) || 0 });
    if (!this.places.has(this.config().server)) this.keep({ server: id });
    this.tell();
  }

  /** Back in a server after an absence: everything that may have changed meanwhile. */
  private async back(server: string): Promise<void> {
    await this.sendCommands(server);
    const st = this.saved(server);
    for (const s of st.scrims.filter((x) => x.status === "planned" && x.message)) {
      const found = await this.reactors(s.channel, s.message!, ANSWERS);
      if (!found) continue;
      let changed = false;
      this.put(server, (x) => x.scrims.filter((y) => y.id === s.id).forEach((y) => (changed = answersOf(y, found))));
      if (changed) await this.showScrim(server, s.id);
    }
    for (const p of st.polls.filter((x) => !x.closed)) if (await this.readVotes(server, p)) await this.pollWord(server, p.id);
    for (const m of this.settings(server).roles.menus) await this.settleRoles(server, m);
    await this.late(server);
    await this.minute(server);
  }
  /** Everybody behind each reaction, but the bot; null when the message is gone or cannot be read. */
  private async reactors(channel: string, message: string, list: readonly string[]): Promise<string[][] | null> {
    const me = this.config().user, out: string[][] = [];
    try {
      for (const e of list) {
        const l: string[] = [];
        for (let after = "";;) {
          const got = await this.rest!.call<{ id: string; username: string; global_name?: string | null }[]>("GET", `/channels/${channel}/messages/${message}/reactions/${encodeURIComponent(e)}?limit=100${after ? `&after=${after}` : ""}`);
          l.push(...got.map((u) => u.id));
          this.meet(got);
          if (got.length < 100) break;
          after = got[got.length - 1].id;
        }
        out.push(l.filter((u) => u !== me));
      }
      return out;
    } catch (e) {
      if (!(e instanceof BotError)) throw e;
      this.app.log.debug("discord bot: reactions not read", e);
      return null;
    }
  }
  private names = new Map<string, string>();
  private meet(l: { id: string; username?: string; global_name?: string | null; nick?: string | null }[]): void {
    for (const u of l) if (u.nick || u.global_name || u.username) this.names.set(u.id, String(u.nick || u.global_name || u.username));
  }
  /** Names for the page: those just met, those remembered. */
  nameOf = (server: string, user: string) => this.names.get(user) ?? this.saved(server).people[user] ?? null;

  private reacted(server: string, d: Data, on: boolean): void {
    const user = String(d.user_id), message = String(d.message_id), e = d.emoji as { id: string | null; name: string }, emoji = e.id ? `${e.name}:${e.id}` : e.name, m = d.member as Member | undefined;
    if (user === this.config().user || m?.user?.bot) return;
    if (m?.user) this.meet([{ ...m.user, nick: m.nick }]);
    const st = this.saved(server), s = st.scrims.find((x) => x.message === message && x.status === "planned"), people = { [user]: this.names.get(user) ?? st.people[user] ?? "" };
    if (s) {
      let changed = false;
      this.put(server, (x) => (x.people = { ...x.people, ...people }, x.scrims.filter((y) => y.id === s.id).forEach((y) => (changed = answer(y, user, emoji, on)))));
      if (on && changed) void this.queue(() => this.onlyOne(server, s.channel, message, user, emoji));
      if (changed) this.later(`s${s.id}`, () => this.queue(() => this.showScrim(server, s.id)));
      return;
    }
    const set = this.settings(server).roles, menu = set.on ? set.menus.find((x) => x.message === message) : null, it = menu?.items.find((x) => same(x.emoji, emoji));
    if (menu && it) void this.queue(() => this.giveRole(server, menu, user, it.role, on, emoji));
  }
  /** Someone who changes their mind: their other answer is taken off, where the bot may. */
  private async onlyOne(server: string, channel: string, message: string, user: string, emoji: string): Promise<void> {
    if (!this.can(server, channel, ["messages"])) return;
    for (const e of ANSWERS) if (!same(e, emoji)) await this.rest?.call("DELETE", `/channels/${channel}/messages/${message}/reactions/${encodeURIComponent(e)}/${user}`).catch(() => {});
  }
  private can(server: string, channel: string, need: Can[]): boolean {
    const p = this.places.get(server), c = p?.channels.find((x) => x.id === channel);
    return !!p && !!c && !missing(channelBits(p, c, this.config().user), need).length;
  }

  // ---------------------------------------------------------------- roles

  private async giveRole(server: string, menu: RoleMenu, user: string, r: string, on: boolean, emoji: string | null): Promise<void> {
    const p = this.places.get(server), it = p?.roles.find((x) => x.id === r);
    if (!p || !it || roleTrouble(p, it)) return;
    try {
      await this.rest?.call(on ? "PUT" : "DELETE", `/guilds/${server}/members/${user}/roles/${r}`);
    } catch (e) {
      if (!(e instanceof BotError)) throw e;
      if (e.kind !== "gone") return this.note(server, { what: "roles", channel: menu.channel, ok: false, why: e.kind });
    }
    this.put(server, (x) => {
      const g = (x.given[menu.id] ??= {}), l = (g[r] ??= []);
      g[r] = on ? [...l.filter((u) => u !== user), user] : l.filter((u) => u !== user);
    });
    if (!on || !menu.one || !emoji) return;
    // One role at most: the one they had goes, with its reaction where the bot may take it off.
    for (const o of menu.items.filter((x) => x.role !== r && (this.saved(server).given[menu.id]?.[x.role] ?? []).includes(user))) {
      await this.giveRole(server, menu, user, o.role, false, null);
      if (menu.message && this.can(server, menu.channel, ["messages"])) await this.rest?.call("DELETE", `/channels/${menu.channel}/messages/${menu.message}/reactions/${encodeURIComponent(o.emoji)}/${user}`).catch(() => {});
    }
  }
  /** Roles taken or given back while the PC was off. */
  private async settleRoles(server: string, menu: RoleMenu): Promise<void> {
    if (!this.settings(server).roles.on || !menu.message) return;
    const found = await this.reactors(menu.channel, menu.message, menu.items.map((x) => x.emoji));
    if (!found) return;
    for (const [i, it] of menu.items.entries()) {
      const had = this.saved(server).given[menu.id]?.[it.role] ?? [];
      for (const u of found[i].filter((x) => !had.includes(x))) await this.giveRole(server, menu, u, it.role, true, it.emoji);
      for (const u of had.filter((x) => !found[i].includes(x))) await this.giveRole(server, menu, u, it.role, false, null);
    }
  }
  /** Posts a menu, or writes it again: its message, then one reaction for each role. */
  async menu(server: string, id: string): Promise<"ok" | "no_channel" | "not_found" | "failed"> {
    const m = this.settings(server).roles.menus.find((x) => x.id === id), c = this.ctx(server);
    if (!m || !c) return "not_found";
    if (!m.channel || !m.items.length) return "no_channel";
    let at: string | null = null;
    await this.queue(async () => {
      at = await this.post(server, "roles", m.channel, menuCard(c, m), m.message);
      if (!at) return;
      const set = this.settings(server);
      saveRaw(this.app.repo, server, { ...set, roles: { on: true, menus: set.roles.menus.map((x) => (x.id === id ? { ...x, message: at } : x)) } });
      await this.react(m.channel, at, m.items.map((x) => x.emoji));
      await this.settleRoles(server, { ...m, message: at });
    });
    this.tell();
    return at ? "ok" : "failed";
  }

  // ---------------------------------------------------------------- who comes in

  private async greet(server: string, l: Data[]): Promise<void> {
    const set = this.settings(server).welcome, p = this.places.get(server), c = this.ctx(server), users = (l as unknown as Member[]).map((m) => m.user).filter((u): u is NonNullable<Member["user"]> => !!u && !u.bot);
    this.seen();
    if (!set.on || !p || !c || !users.length) return;
    this.meet(users);
    if (set.channel) await this.post(server, "welcome", set.channel, hello(c, users.map((u) => u.id), p));
    const r = p.roles.find((x) => x.id === set.role);
    if (!r || roleTrouble(p, r)) return;
    for (const u of users) await this.rest?.call("PUT", `/guilds/${server}/members/${u.id}/roles/${r.id}`).catch((e) => e instanceof BotError ? this.note(server, { what: "roles", channel: "", ok: false, why: e.kind }) : Promise.reject(e));
  }
  private async goodbye(server: string, u: Member["user"]): Promise<void> {
    const set = this.settings(server).welcome, p = this.places.get(server), c = this.ctx(server);
    if (!set.on || !set.bye || !set.channel || !p || !c || !u || u.bot) return;
    await this.post(server, "bye", set.channel, bye(c, u.global_name || u.username, p));
  }
  /** Everybody in the server, five thousand at most; nobody when Discord does not say. */
  private async roster(server: string): Promise<Member[]> {
    const out: Member[] = [];
    try {
      for (let after = "0", n = 0; n < 5; n++) {
        const l = await this.rest!.call<Member[]>("GET", `/guilds/${server}/members?limit=1000&after=${after}`);
        out.push(...l);
        if (l.length < 1000) break;
        after = l[l.length - 1].user!.id;
      }
    } catch (e) {
      if (!(e instanceof BotError)) throw e;
      this.app.log.warn(`discord bot: ${e.message}`);
      return [];
    }
    return out;
  }
  /** Who came in while the PC was off. */
  private async late(server: string): Promise<void> {
    const seen = this.saved(server).seen;
    if (!this.settings(server).welcome.on || !this.members || !seen) return this.seen();
    const news = (await this.roster(server)).filter((m) => m.joined_at && Date.parse(m.joined_at) > Date.parse(seen) && this.fresh(m.joined_at, 7 * 24));
    if (news.length) await this.greet(server, news.slice(0, 60) as unknown as Data[]);
    this.seen();
  }

  // ---------------------------------------------------------------- the player's own messages

  async message(server: string, id: string, what: "send" | "delete"): Promise<"ok" | "no_channel" | "not_found" | "empty" | "failed"> {
    const set = this.settings(server), m = set.messages.list.find((x) => x.id === id);
    if (!m) return "not_found";
    if (what === "delete") {
      if (m.message) await this.queue(() => this.drop(m.channel, m.message!));
      this.own(server, id, { message: null });
      return "ok";
    }
    if (!m.channel) return "no_channel";
    const it = own(m);
    if (!it.content && !it.embeds?.length) return "empty";
    let at: string | null = null;
    await this.queue(async () => void (at = await this.post(server, "message", m.channel, it, m.message)));
    if (at) this.own(server, id, { message: at, sentAt: this.now().toISOString() });
    return at ? "ok" : "failed";
  }
  private own(server: string, id: string, v: Partial<ServerSettings["messages"]["list"][number]>): void {
    const set = this.settings(server);
    saveRaw(this.app.repo, server, { ...set, messages: { list: set.messages.list.map((x) => (x.id === id ? { ...x, ...v } : x)) } });
    this.tell();
  }
  private async sendOwn(server: string): Promise<void> {
    const now = this.now();
    for (const m of this.settings(server).messages.list.filter((x) => x.at && Date.parse(x.at) <= now.getTime() && x.channel)) {
      const late = !this.fresh(m.at!), it = own(m), next = nextTime(m.at!, m.every, now);
      // Its hour passed long ago, the PC was off: not sent in the middle of the night two days later.
      const at = late || (!it.content && !it.embeds?.length) ? null : await this.post(server, "message", m.channel, it);
      this.own(server, m.id, { at: next, ...(at ? { message: at, sentAt: now.toISOString() } : {}) });
      if (late) this.note(server, { what: "message", channel: m.channel, ok: false, why: "late" });
    }
  }

  // ---------------------------------------------------------------- commands

  private async sendCommands(server: string): Promise<void> {
    const set = this.used(server), { app } = this.config(), list = definitions(set, set.lang ?? this.app.settings().lang), key = JSON.stringify([app, list]);
    if (this.state !== "on" || !this.places.has(server) || this.saved(server).commands === key || (!list.length && !this.saved(server).commands)) return;
    try {
      await this.rest!.call("PUT", `/applications/${app}/guilds/${server}/commands`, list);
      this.put(server, (x) => void (x.commands = list.length ? key : ""));
    } catch (e) {
      if (!(e instanceof BotError)) throw e;
      this.note(server, { what: "commands", channel: "", ok: false, why: e.kind });
      this.app.log.warn(`discord bot: ${e.message}`);
    }
  }
  /** One question at a time, and not more often than that. */
  private tooFast(key: string, gap: number, most: number, within: number): number {
    const now = this.now().getTime(), l = (this.asked.get(key) ?? []).filter((x) => now - x < within);
    if (this.asked.size > 500) this.asked.clear();
    if (l.length && now - l[l.length - 1] < gap) return Math.ceil((gap - now + l[l.length - 1]) / 1000);
    if (l.length >= most) return Math.ceil((within - now + l[0]) / 1000);
    this.asked.set(key, [...l, now]);
    return 0;
  }
  private async asks(d: Data): Promise<void> {
    const server = String(d.guild_id ?? ""), set = this.used(server), c = this.ctx(server, set), data = (d.data ?? {}) as { name?: string; options?: { name: string; value?: unknown; focused?: boolean }[] };
    const reply = (type: number, body?: unknown, files: Picture[] = []) => this.rest!.call("POST", `/interactions/${d.id}/${d.token}/callback`, { type, data: body }, { files, now: true });
    if (!c || !this.places.has(server)) return;
    const o = Object.fromEntries((data.options ?? []).map((x) => [x.name, String(x.value ?? "")])), kind = Number(d.type);
    if (kind === 4) {
      const f = data.options?.find((x) => x.focused);
      return void await reply(8, { choices: !f ? [] : f.name === "weapon" || f.name === "map" ? suggest(c, f.name, String(f.value ?? "")) : this.proposed(server, c, data.name ?? "", d.member as Member | undefined, f.name, String(f.value ?? "")) });
    }
    if (kind !== 2) return;
    const name = data.name ?? "", m = d.member as Member | undefined, user = m?.user?.id ?? "", alone = async (text: string) => void await reply(4, { content: text, flags: EPHEMERAL, allowed_mentions: { parse: [] } });
    if ((CAPTAIN_COMMANDS as readonly string[]).includes(name)) return await this.captain(server, c, d, name as CaptainId, o, reply, alone);
    if (!set.commands.on || !(set.commands.list as string[]).includes(name)) return await alone(say(c, "cmdOff"));
    if (set.commands.role && !m?.roles?.includes(set.commands.role)) return await alone(say(c, "cmdRole", { role: `<@&${set.commands.role}>` }));
    const wait = this.tooFast(user, ASK_EVERY_MS, 30, 10 * MIN);
    if (wait) return await alone(say(c, "cmdWait", { n: wait }));
    const flags = set.commands.hidden ? EPHEMERAL : 0;
    if (name === "splats") return await this.question(c, d, o.question ?? "", flags, reply, alone);
    if (name === "rotation") await this.maps();
    const out = fit(name === "rotation" ? rotationNow(c, o.mode) : name === "stats" ? stats(c, o) : name === "weapon" ? weapon(c, o.weapon ?? "") : name === "map" ? map(c, o.map ?? "") : name === "session" ? session(c) : name === "replays" ? lastReplays(c, this.saved(server).scrims) : name === "poll" ? pollNow(c, ofMine(set, m?.roles ?? [], this.saved(server).polls)) : nextScrim(c, ofMine(set, m?.roles ?? [], this.saved(server).scrims)));
    await reply(4, { ...wire(out), flags }, await this.files(out));
  }
  /** What this member may act on: the scrims and the polls of the rosters they run. Those of nobody: for who runs them all. */
  private inHand(server: string, c: Ctx, m: Member | undefined) {
    const mine = runs(c.set, m?.roles ?? [], m?.permissions), has = (x: { roster?: string | null }) => (rosterOf(c.set, x.roster) ? mine.some((r) => r.id === x.roster) : mine.length > 0 && mine.length === c.set.rosters.list.length);
    const l = this.saved(server).scrims.filter(has).sort((a, b) => a.at.localeCompare(b.at)), at = (s: Scrim) => Date.parse(s.at) - c.now.getTime();
    return {
      mine, coming: l.filter((s) => s.status === "planned" && at(s) > -HOUR), played: l.filter((s) => s.status !== "cancelled" && at(s) < 0 && at(s) > -14 * DAY).reverse(),
      polls: c.set.polls.list.flatMap((p) => goesTo(c.set, p).filter((x) => x.roster ? mine.some((r) => r.id === x.roster) : x.channel && mine.some((r) => r.channel === x.channel || r.polls === x.channel)).map((x) => ({ id: x.roster ? `${p.id}:${x.roster}` : p.id, p, roster: x.roster, channel: x.channel }))),
    };
  }
  private readonly scrimWord = (c: Ctx) => (s: Scrim) => `${scrimName(c, s).replace(/\\/g, "")}, ${new Date(s.at).toLocaleDateString(c.lang, { weekday: "long", day: "numeric", month: "long" })}, ${fmtTime(s.at, c.lang)}${rosterName(c.set, s.roster) ? ` (${rosterName(c.set, s.roster)})` : ""}`;
  private readonly pollName = (c: Ctx) => (x: { p: PollPlan; roster: string | null }) => `${x.p.name || x.p.question || c.d.bot.polls[x.p.kind]}${rosterName(c.set, x.roster) ? ` (${rosterName(c.set, x.roster)})` : ""}`;
  /** What is proposed to a captain while they type. */
  private proposed(server: string, c: Ctx, command: string, m: Member | undefined, field: string, typed: string): { name: string; value: string }[] {
    const x = this.inHand(server, c, m);
    if (!x.mine.length) return [];
    if (field === "day") return daysFor(c, typed);
    if (field === "hour") return hoursFor(c, typed);
    if (field === "roster") return listOf(x.mine, typed, (r) => r.name);
    return field !== "which" ? [] : command === "ask" ? listOf(x.polls, typed, this.pollName(c)) : listOf(command === "score" ? x.played : x.coming, typed, this.scrimWord(c));
  }
  /** What a captain asks for is done on Discord, and nowhere else. */
  private async captain(server: string, c: Ctx, d: Data, name: CaptainId, o: Record<string, string>, reply: (type: number, body?: unknown) => Promise<unknown>, alone: (text: string) => Promise<void>): Promise<void> {
    const m = d.member as Member | undefined, x = this.inHand(server, c, m), chan = (id: string) => `<#${id}>`;
    if (!x.mine.length) return await alone(say(c, "capNot"));
    const wait = this.tooFast(m?.user?.id ?? "", ASK_EVERY_MS, 30, 10 * MIN);
    if (wait) return await alone(say(c, "cmdWait", { n: wait }));
    let job: () => Promise<string>, done: string;
    if (name === "plan") {
      const r = x.mine.length === 1 && !o.roster ? x.mine[0] : pickFrom(x.mine, o.roster ?? "", (y) => y.name), at = whenOf(c, o.day ?? "", o.hour ?? "");
      if (!r) return await alone(say(c, "capWhich"));
      if (!at || at <= c.now) return await alone(say(c, "capWhen"));
      if (!r.channel) return await alone(say(c, "capChannel"));
      const by = m?.nick || m?.user?.global_name || m?.user?.username || "";
      done = say(c, "capPlanned", { c: chan(r.channel), t: stamp(at.toISOString(), "F") });
      job = () => this.scrim(server, { at: at.toISOString(), vs: o.team ?? "", format: /^BO[3579]$/.test(o.format ?? "") ? o.format : "", roster: r.id, by });
    } else if (name === "ask") {
      const p = x.polls.length === 1 && !o.which ? x.polls[0] : pickFrom(x.polls, o.which ?? "", this.pollName(c));
      if (!p) return await alone(say(c, x.polls.length && !o.which ? "capWhich" : "capNothing"));
      if (!p.channel) return await alone(say(c, "capChannel"));
      done = say(c, "capAsked", { c: chan(p.channel) });
      job = () => this.poll(server, p.p.id, "send", p.roster);
    } else {
      const s = pickFrom(name === "score" ? x.played : x.coming, o.which ?? "", this.scrimWord(c));
      if (!s) return await alone(say(c, "capNothing"));
      done = say(c, name === "score" ? "capScored" : "capCancelled");
      job = () => this.scrim(server, name === "score" ? { id: s.id, score: { a: Number(o.us), b: Number(o.them) } } : { id: s.id, cancel: true });
    }
    // Discord waits three seconds, and a message with its reactions may take longer.
    await reply(5, { flags: EPHEMERAL });
    const r = await job();
    const text = r === "ok" && (name !== "plan" || this.saved(server).scrims.at(-1)?.message) ? done : say(c, r === "bad_date" ? "capWhen" : r === "no_channel" ? "capChannel" : "capFailed");
    await this.rest!.call("PATCH", `/webhooks/${this.config().app}/${d.token}/messages/@original`, { content: text, allowed_mentions: { parse: [] } }, { now: true });
  }
  /** The maps of the moment, without making anybody wait: Discord gives an answer three seconds. */
  async maps(): Promise<void> {
    const job = this.app.schedules.refresh().catch(() => {});
    if (this.app.schedules.hasData()) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([job, new Promise<void>((ok) => (t = setTimeout(ok, 1800)))]);
    clearTimeout(t);
  }
  private async question(c: Ctx, d: Data, q: string, flags: number, reply: (type: number, body?: unknown) => Promise<unknown>, alone: (text: string) => Promise<void>): Promise<void> {
    if (!this.app.micro.level()) return await alone(say(c, "askNone"));
    const wait = this.tooFast(`ask:${d.guild_id}`, 0, c.set.ask.perHour, HOUR);
    if (wait) return await alone(say(c, "cmdWait", { n: wait }));
    await reply(5, { flags });
    const text = await this.app.micro.answer(q.slice(0, 300), c.set.ask.ai).catch((e) => (this.app.log.warn("discord bot: a question was not answered", e), null));
    await this.rest!.call("PATCH", `/webhooks/${this.config().app}/${d.token}/messages/@original`, wire(fit({ content: `> ${plain(q).slice(0, 300)}\n${text ? plain(text) : say(c, "askLost")}` })), { now: true });
  }

  // ---------------------------------------------------------------- once a minute

  /** The line under its name. */
  private show(): void {
    const { status } = this.config(), c = [...this.places.keys()].map((id) => this.ctx(id)).find((x) => x) ?? ctxOf(this.app, clean({}), this.now());
    if (!c || !status) return this.line?.presence(null);
    const s = status === "session" ? sessionsFor(c).sessions[0] : null;
    if (s?.current) return this.line?.presence(`${s.wins} - ${s.losses}`);
    const x = this.app.schedules.current(c.now).find((y) => y.mode === "x") ?? this.app.schedules.current(c.now).find((y) => y.mode === "fest");
    this.line?.presence(x ? `${modeOf(c, x.mode)} · ${ruleOf(c, x.rule)} : ${x.stages.map((y) => c.loc.name("stage", y.id, y.name)).join(", ")}` : null);
  }
  private keepShown(): Promise<void> {
    this.show();
    return Promise.resolve();
  }
  /** New badges of the game, seen when SPLATS reads the profile. */
  private newBadges(): void {
    const id = this.app.accountId, l = id ? this.app.repo.getProfile(id)?.extras?.badges : null;
    if (!id || !l) return;
    const ids = l.map((b) => b.id), before = this.badges ?? (() => {
      try {
        return JSON.parse(this.app.repo.getMeta(`botBadges:${id}`) ?? "null") as string[] | null;
      } catch {
        return null;
      }
    })();
    if (before && ids.length === before.length) return void (this.badges = ids);
    const news = before ? l.filter((b) => !before.includes(b.id) && b.desc) : [];
    this.badges = ids;
    this.app.repo.setMeta(`botBadges:${id}`, JSON.stringify(ids));
    if (news.length && news.length < 10) this.onFeats(id, { badges: news.map((b) => b.desc!) });
  }
  private async minute(server: string): Promise<void> {
    if (this.state !== "on" || !this.places.has(server)) return;
    this.ready();
    for (const f of [this.keepSession, this.keepRotations, this.sendSets, this.keepCodes, this.sendWeek, this.callScrims, this.keepPolls, this.sendOwn]) await (f as (id: string) => Promise<void>).call(this, server);
  }
  async tick(): Promise<void> {
    if (this.state !== "on") return;
    this.newBadges();
    this.show();
    for (const id of [...this.places.keys()]) await this.minute(id);
    this.seen();
  }
  /** Another language of the app: the commands are told again in it. */
  refresh(): void {
    for (const id of this.places.keys()) void this.queue(() => this.sendCommands(id));
  }
  /** From the app's timer: one round at a time. */
  round(): void {
    if (this.state === "on") void this.queue(() => this.tick());
  }

  // ---------------------------------------------------------------- for the page

  /** "Send me one now": an example in the channel chosen, without calling anybody. */
  async trial(server: string, part: string, m: Message): Promise<"ok" | "no_channel" | "failed"> {
    const set = this.settings(server), channel = (set[part as "recap"] as { channel?: string } | undefined)?.channel;
    if (!channel) return "no_channel";
    let at: string | null = null;
    await this.queue(async () => void (at = await this.post(server, "trial", channel, { ...m, ping: {} })));
    return at ? "ok" : "failed";
  }
  /** What a part would post now, as Discord would show it. */
  example = (server: string, set: ServerSettings): Ctx | null => this.ctx(server, set);
  invite = () => (this.config().app ? inviteUrl(this.config().app) : null);
  /** What stops a part from working: nothing chosen, a channel that is gone, a right that is missing. */
  trouble(server: string, channel: string, need: Can[]): { code: "gone" | "rights"; need?: Can[] } | null {
    const p = this.places.get(server), c = p?.channels.find((x) => x.id === channel);
    if (!p || !channel) return null;
    if (!c || !isText(c)) return { code: "gone" };
    const l = missing(channelBits(p, c, this.config().user), need);
    return l.length ? { code: "rights", need: l } : null;
  }
}
type Member = { permissions?: string; user?: { id: string; username: string; global_name?: string | null; bot?: boolean }; nick?: string | null; roles?: string[]; joined_at?: string };
