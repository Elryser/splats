// A conversation with SPLATS (1.9.2), spoken or typed: what is meant, what it follows from, the answer, what has to be done
// in the window or in the engine, and the coach's word. Nothing said is kept: the last question and the last ten that were
// not understood stay in memory while SPLATS runs, no more.
import { join } from "node:path";
import type { AppLang } from "splats/lang.ts";
import { Localizer } from "splats/lexicon/localize.ts";
import { stageList } from "splats/lexicon/stages.ts";
import type { MatchRow, Rule } from "splats/types.ts";
import type { TeamRow } from "splats/analyze/performance.ts";
import type { Part, Pick } from "splats/coach/voice.ts";
import type { HeardLine, Host, WindowOrder } from "splats/micro/brain.ts";
import { goalsOf } from "splats/analyze/analysis_api.ts";
import { listSeasons } from "splats/analyze/seasons.ts";
import { SECTIONS, SETTINGS } from "splats/ui/js/settings_index.js";
import { type Act, answer, type Question, type Talk } from "./answers.ts";
import { alike } from "./alike.ts";
import { Aloud } from "./aloud.ts";
import { type About, Coach, type Topic } from "./coach.ts";
import type { Order } from "./drive.ts";
import { Figures } from "./figures.ts";
import { FigureTalk } from "./figure_talk.ts";
import { figureOf, fromEnglish, numberOf, speechOf } from "./langs.ts";
import type { Filter } from "./meaning.ts";
import { type Meant, Mind, TAKES } from "./mind.ts";
import type { By, Metric, Order as OrderOf, Span } from "./words.ts";
import { more, MORE_ASKS } from "./more.ts";
import { type Block, entriesOf, type Entry, type PageFilter, Pages, type Seen, TOUR } from "./pages.ts";
import { Teller } from "./say.ts";
import { between, list, NO_SPACES, type Said, simple, type Speech, spoken, VERB_LAST, ways } from "./understand.ts";
import { fill } from "splats/i18n_server.ts";
import { Ai } from "./ai.ts";
import { groundOf } from "./ground.ts";
import { type Ground, Names, Talker } from "./smart.ts";

/** How long the last question is remembered, and SPLATS's own ones wait for their answer. */
const MEMORY_MS = 90_000, ASKED_MS = 40_000, HUSH_MS = 3 * 3600_000, MISSES = 10, ATLAS_MS = 6 * 3600_000, WINDOW_MS = 4000;
/** The questions that may follow "and in Zones?", and those that follow each other in time. */
const BY_RULE = ["xp", "peak", "goal", "ghost", "top", "when", "best", "worst"], IN_TIME = ["now", "next", "when", "left", "after"];
/** What the weapon played most looks like in an example. */
const WEAPONS = 40;

/** What is said back. `listen`: SPLATS has asked something. `about`: what the coach may add to it. */
export type Turn = { parts: Part[]; ask: string | null; listen?: boolean; about?: About; page?: string; /** Nothing more to add (an order, a joke, a page being read). */ closed?: boolean; after?: "sleep" | "hush" };
type Asked = { until: number } & ({ q: Question | "more" | "how" | "update" } | { q: "open"; page: string } | { q: "guess"; m: Meant } | { q: "find"; n: number });
type Prev = { m: Meant; nth: number; at: number };
type Data = { key: string; rows: MatchRow[]; team: TeamRow[] | null; coach: { at: number; c: Coach } | null };

/** Every way of saying a thing once before the first one comes back. */
export function bag(random = Math.random): Pick {
  const left = new Map<string, number[]>(), last = new Map<string, number>();
  return (key, n) => {
    if (n < 2) return 0;
    let l = left.get(key);
    if (!l?.length) l = [...Array(n).keys()].map((i) => ({ i, r: random() })).sort((a, b) => a.r - b.r).map((x) => x.i);
    // Not twice in a row when the bag has just been filled again.
    if (l.length > 1 && l[0] === last.get(key)) l.push(l.shift()!);
    const i = l.shift()!;
    left.set(key, l);
    last.set(key, i);
    return i;
  };
}

export class Conversation {
  l!: Speech;
  lang!: AppLang;
  mind!: Mind;
  private built = "";
  private aloud!: Aloud;
  private pages: Pages;
  private entries: Entry[] = [];
  private seen: Seen[] = [];
  private toured: { key: string; at: number } | null = null;
  private data: Data | null = null;
  private pick: Pick;
  private prev: Prev | null = null;
  private asked: Asked | null = null;
  private reading: { lines: string[]; at: number } | null = null;
  private lastParts: Part[] = [];
  private lastAdvice: { how: string; vars: Record<string, unknown>; about: About } | null = null;
  private advised = 0;
  /** What the last answer was about. */
  private subject: Filter = {};
  private pause: { until: number; timer: ReturnType<typeof setTimeout> } | null = null;
  private hushUntil = 0;
  /** The player's own language model (1.9.2), if they gave one; and whether it is being waited for. */
  readonly ai: Ai;
  private talker: Talker;
  private people: Names;
  thinking = false;
  private orders = new Map<number, (body: Record<string, unknown> | null) => void>();
  private n = 0;
  heard: HeardLine | null = null;
  missed: HeardLine[] = [];
  /** What must be said without having been asked: the end of a break. */
  onTurn: (t: Turn) => void = () => {};
  /** The list for Vosk is longer once the pages have been read. */
  onLearned: () => void = () => {};

  constructor(readonly host: Host, private random: () => number = Math.random) {
    this.pick = host.pick ?? bag(random);
    this.pages = new Pages({ base: () => this.base(), lang: () => this.lang, log: host.app.log });
    this.ai = new Ai({ app: host.app, now: () => this.now(), get: host.get });
    this.people = new Names(() => this.players(), (n) => this.mind.isWord(n));
    this.talker = new Talker(this.ai, () => this.ground());
    this.prepare();
  }
  private get app() {
    return this.host.app;
  }
  now = () => this.host.now?.() ?? new Date();
  /** Where SPLATS answers on this PC: written by its server. */
  private base(): string | null {
    try {
      const port = Number(Deno.readTextFileSync(join(this.app.paths.run, "port")));
      return port ? `http://127.0.0.1:${port}/` : null;
    } catch {
      return null;
    }
  }

  // ---------------------------------------------------------------- what it knows

  /** The names of the game in the app's language, and the player's weapons; again when one of them has changed. */
  prepare(): boolean {
    const { app } = this, id = app.accountId, { lang } = app.settings(), loc = new Localizer(app.repo.lexicon(), lang);
    if (!id) return false;
    const maps = stageList(app.repo, id, loc), counts = [...app.repo.weaponCounts(id)].sort((a, b) => b.n - a.n);
    const weapons = counts.slice(0, WEAPONS).map((w) => ({ id: w.weaponId, name: loc.name("weapon", w.weaponId, w.weaponName) }));
    const met = loc.known("weapon").sort((a, b) => numberOf(a) - numberOf(b)).slice(0, 400).map((w) => ({ id: w, name: loc.name("weapon", w, "") })).filter((w) => w.name), abilities = loc.known("power").map((p) => ({ id: p, name: loc.name("power", p, "") })).filter((p) => p.name);
    const key = JSON.stringify([lang, maps, weapons, met.length, abilities.length]);
    if (key === this.built) return false;
    // Another language: what was read, found or asked in the one before is of no use.
    if (this.lang && this.lang !== lang) Object.assign(this, { seen: [], entries: [], toured: null, prev: null, asked: null, reading: null });
    if (this.data) this.data.coach = null;
    this.built = key;
    this.lang = lang;
    this.l = speechOf(lang);
    this.mind = new Mind(this.l, { maps, weapons, met: met.length ? met : weapons, abilities }, lang);
    // A name that already says something here ("zone", "blaster") stays what it is.
    this.english = lang.startsWith("en") ? [] : fromEnglish(lang, this.l, maps, [...weapons, ...met]).flatMap(([way, own]) => {
      const { units, spans } = this.mind.tagger.read(way), whole = spans.length === 1 && spans[0].to - spans[0].from === units.length ? spans[0].is.map(([k]) => k) : [], figure = whole.includes("n") || /^\d+$/.test(way);
      return whole.length && !figure ? [] : [{ re: new RegExp(`(?<![\\p{Script=Latin}\\p{N}-])${way.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/[ -]+/g, "s?[ -]")}s?(?![\\p{Script=Latin}\\p{N}-])`, "gu"), own, figure }];
    });
    this.aloud = new Aloud(lang, this.teller(new Map()).d, this.l.aloud ?? []);
    if (this.seen.length) this.index();
    return true;
  }
  /** The titles, the lines and the buttons of the pages: words to listen for. */
  labels(): string[] {
    const out = new Set<string>();
    for (const s of this.seen) {
      for (const b of s.buttons) out.add(b);
      for (const b of s.blocks) [b.title, ...b.lines.filter((x) => x.length > 1 && !/\d/.test(x[0])).map((x) => x[0])].forEach((x) => out.add(x));
    }
    const d = this.ui();
    for (const x of SETTINGS as { key: string }[]) out.add(d(x.key));
    return [...out].filter((x) => x && x.split(" ").length <= 6 && !this.mind.isName(x));
  }
  /** Traditional Chinese: a name as the pages write it, from the simplified characters it was understood in. */
  private written(name: string): string {
    return (this.l.simplified && this.labels().find((x) => simple(x) === name)) || name;
  }
  /** A sentence of the pages, by its key. */
  private ui(): (key: string, vars?: Record<string, unknown>) => string {
    const d = this.teller(new Map()).d as unknown as Record<string, unknown>;
    return (key, vars = {}) => {
      const v = key.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], d);
      return typeof v === "string" ? v.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? "")) : "";
    };
  }
  private index(): void {
    this.entries = entriesOf(this.seen, (n) => this.mind.isName(n), this.mind.topics);
    this.mind.learn(this.entries);
  }
  /** Reads every page once, in the background: what SPLATS can talk about. Whoever asks meanwhile waits for the same reading. */
  tour(): Promise<void> {
    return this.touring ??= this.readAll().finally(() => (this.touring = null));
  }
  private touring: Promise<void> | null = null;
  private async readSoon(): Promise<void> {
    let late: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([this.tour().catch(() => {}), new Promise((r) => (late = setTimeout(r, 9000)))]);
    clearTimeout(late);
  }
  private async readAll(): Promise<void> {
    const id = this.app.accountId, key = `${id}|${this.lang}`;
    if (!id || !this.base() || (this.toured?.key === key && Date.now() - this.toured.at < ATLAS_MS)) return;
    this.toured = { key, at: Date.now() };
    const rows = this.facts().rows, session = this.figures().sessions[0]?.id ?? null, seen: Seen[] = [];
    for (const page of TOUR(rows.at(-1)?.key ?? null, session)) {
      try {
        seen.push(...await this.pages.tour(page));
      } catch (e) {
        this.app.log.debug(`micro: ${page} not read`, e);
      }
    }
    if (key !== `${id}|${this.lang}`) return; // the language has changed meanwhile
    if (!seen.length) return void (this.toured = null);
    this.seen = seen;
    this.index();
    this.app.log.info(`micro: ${seen.length} pages read, ${this.entries.length} things to talk about`);
    this.onLearned();
  }

  // ---------------------------------------------------------------- the player's matches

  private facts(): Data {
    const { app } = this, id = app.accountId!, rows = app.repo.allMatches({ accountId: id }), key = `${id}|${rows.length}|${rows.at(-1)?.key}|${rows[0]?.key}`;
    if (this.data?.key !== key) this.data = { key, rows, team: null, coach: null }, this.people?.forget();
    return this.data;
  }
  private figures(): Figures {
    const d = this.facts(), id = this.app.accountId!;
    return new Figures({ rows: d.rows, team: () => (d.team ??= this.app.repo.teamRows({ accountId: id })), gapMin: this.app.settings().sessionGapMin, now: this.now() });
  }
  private teller(stages = new Map(this.data?.rows.map((r) => [r.stageId, r.stageName]) ?? [])): Teller {
    return new Teller(this.l ?? speechOf(this.app.settings().lang), this.lang ?? this.app.settings().lang, new Localizer(this.app.repo.lexicon(), this.app.settings().lang), this.pick, stages);
  }
  /** What it sees in the matches is looked for again after each match, and every ten minutes (the rotations change). */
  coach(): Coach {
    const d = this.facts(), at = this.now().getTime();
    if (!d.coach || at - d.coach.at > 600_000) d.coach = { at, c: new Coach({ app: this.app, id: this.app.accountId!, t: this.teller(), g: this.figures(), now: this.now(), pick: this.pick }) };
    return d.coach.c;
  }

  // ---------------------------------------------------------------- one turn

  line = (key: string, vars: Record<string, unknown> = {}) => this.teller().say(key, vars);
  private only = (mood: Part["mood"], key: string, vars: Record<string, unknown> = {}, more: Partial<Turn> = {}): Turn => ({ parts: [{ mood, text: this.line(key, vars) }], ask: key, ...more });

  private english: { re: RegExp; own: string; /** Only a figure: ".52". */ figure: boolean }[] = [];
  /** What was typed, as it would have been said, and the English names of the game as this language has them. */
  private asSaid(text: string): string {
    const { l } = this;
    let s = ` ${(l.simplified ? simple(text) : text).toLowerCase().normalize("NFC").replace(/[’`´]/g, "'").replace(/[?!.,;:«»"()]+(?=\s|$)|(?<=\s)[«"(]+/g, " ")} `;
    if (this.lang.startsWith("en")) s = s.replace(/(\d{1,2})(?::\d\d)? ?([ap])\.?m\b\.?/g, (_, h, m) => String(Number(h) % 12 + (m === "p" ? 12 : 0)));
    for (const [re, to] of l.typed ?? []) s = s.replace(new RegExp(re, "gu"), to);
    s = s.replace(/\d+/g, (n) => ` ${figureOf(l, n)} `).replace(/[^\p{L}\p{M}\p{N}' ー-]+/gu, " ").replace(/\s+/g, " ").trim();
    for (const { re, own } of this.english.filter((x) => !x.figure)) s = s.replace(re, () => own);
    // "Avec la .52", or ".52" alone; not "mes 52 derniers matchs", nor "pause 52".
    for (const { re, own } of this.english.filter((x) => x.figure)) {
      const m = [...s.matchAll(re)][0], side = (text: string, last: boolean) => {
        const { units, spans } = this.mind.tagger.read(text, false);
        return spans.some((x) => x.is.some(([k]) => ["r.with", "r.against", "v.beat", "v.play"].includes(k)) && (last ? units.length - x.to <= 1 : x.from === 0));
      };
      if (m && (m[0] === s || side(s.slice(0, m.index), true) || (VERB_LAST.test(s) && side(s.slice(m.index + m[0].length), false)))) s = s.replace(m[0], () => own);
    }
    return s;
  }

  /** How much of a sentence is understood (0 to 1), and which of the simple questions it is: to tell a call from ordinary talk. */
  score(text: string): number {
    if (this.asked && Date.now() < this.asked.until && (this.ordinal(text) || (this.mind.known.find(text)?.score ?? 0) >= 0.85)) return 1;
    return this.mind.mean(text)?.score ?? 0;
  }
  means(text: string): string | null {
    const k = this.mind.known.find(text);
    return k && k.score >= 0.8 ? k.said.ask : null;
  }

  /** Null: nothing to say (a "yes" to nothing). `sure`: how clearly it was heard; below, what cannot be undone is not done. */
  async turn(raw: string, o: { typed?: boolean; free?: string; sure?: number; named?: boolean } = {}): Promise<Turn | null> {
    if (!this.app.accountId) return this.only("even", "nothing", {}, { closed: true });
    this.prepare();
    const text = o.typed ? this.asSaid(raw) : raw, asked = this.asked && Date.now() < this.asked.until ? this.asked : null;
    const reply = asked ? await this.reply(asked, text, o) : null;
    if (reply) return this.done(raw, reply);
    const least = o.typed ? 0.5 : o.named === false ? 0.8 : 0.6;
    let m = this.mind.mean(text), used = text;
    // It may be about a page that is still being read for the first time.
    if ((m?.score ?? 0) < least && o.typed && !this.seen.length) await this.readSoon(), m = this.mind.mean(text);
    // Heard again without the list, it may make more sense.
    const again = o.free && (m?.score ?? 0) < 0.8 ? this.mind.mean(o.free) : null;
    if (again && again.score > (m?.score ?? 0) + 0.1) m = again, used = o.free!;
    const kept = this.prev && Date.now() - this.prev.at < MEMORY_MS ? this.prev : null;
    if (!m || m.score < least) {
      if (o.named === false && !o.typed) return null;
      const said = await this.think(o.free || raw, null);
      return this.done(raw, said ?? this.lost(o.free || raw, m));
    }
    this.asked = null;
    const then = this.follow(m, kept, used);
    if (!then) return null;
    const t = await this.act(then.m, then.nth, { ...o, text: used });
    if (t && remembered(then.m, t)) this.prev = { ...then, at: Date.now() };
    if (!t) return null;
    return this.done(raw, (this.ai.always() && worthThinking(then.m, t) ? await this.think(o.free || raw, t) : null) ?? this.advise(t, then.m));
  }

  // ---------------------------------------------------------------- the player's own language model

  /** Its answer in place of SPLATS's own (`t`), or where SPLATS did not understand; null: it has none. */
  private async think(raw: string, t: Turn | null): Promise<Turn | null> {
    if (!this.ai.ready()) return null;
    this.thinking = true;
    try {
      const r = await this.talker.answer(raw, t ? t.parts.map((p) => p.text).join(" ") : null, t?.about, !!t?.ask && PEOPLE.includes(t.ask));
      if (!r) return null;
      if ("text" in r) return { parts: [{ text: r.text, mood: t?.parts[0]?.mood ?? "even" }], ask: t?.ask ?? "ai", about: t?.about, page: t?.page, closed: true };
      // An order put in SPLATS's words: done as if the player had said it so.
      const text = this.asSaid(r.order), order = this.mind.mean(text);
      return order && order.score >= 0.6 && (order.kind === "go" || (order.kind === "ask" && order.said.ask.startsWith("do."))) ? await this.act(order, 0, { typed: true, text }) : null;
    } catch (e) {
      this.app.log.warn("micro: the language model's answer was not used", e);
      return null;
    } finally {
      this.thinking = false;
    }
  }
  /** What SPLATS answers to a question of the model's: only what informs, and the conversation stays where it was. */
  private look = async (q: string): Promise<string | null> => {
    const text = this.asSaid(q), m = this.mind.mean(text);
    if (!m || m.score < 0.55 || m.kind === "go" || m.kind === "more" || (m.kind === "ask" && (m.said.ask.startsWith("do.") || DOES.includes(m.said.ask)))) return null;
    const { asked, prev, subject, reading } = this;
    try {
      return (await this.act(m, 0, { typed: true, text }))?.parts.map((p) => p.text).join(" ").trim() || null;
    } finally {
      Object.assign(this, { asked, prev, subject, reading });
    }
  };
  private ground(): Ground {
    const { app } = this;
    return groundOf({ app, id: app.accountId!, t: this.teller(), g: this.figures(), coach: this.coach(), now: this.now(), examples: this.examples(), look: this.look, names: this.people });
  }
  /** Everybody the player has met, and their friends: what must not be sent. */
  private players(): string[] {
    const { repo, accountId: id } = this.app;
    return [...(repo.db.prepare("SELECT DISTINCT name FROM players WHERE account_id = ?").all(id!) as { name: string }[]).map((x) => x.name), ...repo.teams(id!).flatMap((t) => [t.name, ...t.members.map((m) => m.name)])];
  }
  /** What can be asked, by theme, with the player's own weapon and map in the sentences. */
  examples(): Record<string, string[]> {
    const { l } = this, { repo, accountId: id } = this.app;
    if (!l || !id) return {};
    const top = [...repo.weaponCounts(id)].sort((a, b) => b.n - a.n).find((w) => spoken(w.weaponName)), loc = new Localizer(repo.lexicon(), this.app.settings().lang);
    const last = this.facts().rows.at(-1), vars = { weapon: top ? loc.name("weapon", top.weaponId, top.weaponName) : "…", map: last ? loc.name("stage", last.stageId, last.stageName) : "…", rule: list(l.rules.zones!)[0] };
    return Object.fromEntries(Object.entries(l.examples ?? {}).map(([k, s]) => [k, list(s).map((x) => fill(x, vars))]));
  }

  /** In writing, the answers that a click gives: yes and no to its own question, else what goes further. */
  offers(t: Turn): string[] {
    const o = this.l.offer ?? {}, q = this.asked && Date.now() < this.asked.until ? this.asked : null;
    if (q) return q.q === "find" && q.n > 1 ? [] : (q.q === "how" ? [o.how] : [o.yes, o.no]).filter(Boolean);
    return t.about?.metric ? [o.more, o.why, o.tip].filter(Boolean) : t.about?.topics?.length ? [o.tip].filter(Boolean) : [];
  }
  private done(raw: string, t: Turn): Turn {
    const at = this.now().toISOString(), text = t.parts.map((p) => p.text).join(" ");
    this.heard = { text: raw, ask: t.ask, answer: text, at };
    if (t.parts.length && t.ask !== "repeat") this.lastParts = t.parts;
    return t;
  }
  /** Nothing close enough: the nearest thing, if there is one, else it says so. */
  private lost(raw: string, m: Meant | null): Turn {
    const line = { text: raw, ask: null, answer: "", at: this.now().toISOString() };
    this.missed = [line, ...this.missed.filter((x) => x.text !== raw)].slice(0, MISSES);
    const q = m && m.score >= 0.42 && !(m.kind === "page" && m.entry.label) ? this.describe(m) : null;
    if (!q) return this.only("even", "missed", {}, { ask: null, closed: true });
    this.asked = { q: "guess", m: m!, until: Date.now() + ASKED_MS };
    return this.only("even", "guess", { q }, { ask: null, listen: true, closed: true });
  }
  private describe(m: Meant): string | null {
    const t = this.teller(), where = "f" in m ? t.where(m.f) : "";
    if (m.kind === "ask") return m.said.text;
    if (m.kind === "page") return `${this.aloud.text(m.entry.label ?? m.entry.title)} ${where}`.trim();
    if (m.kind === "figure") return `${this.l.say[`name.${m.frame.metric}`] ?? ""} ${where}`.trim() || null;
    return null;
  }

  /** What was asked, once the conversation is taken into account. */
  private follow(m: Meant, prev: Prev | null, text = ""): { m: Meant; nth: number } | null {
    if (m.kind === "more") {
      // "Et en Tour ?": the same question, elsewhere.
      if (prev && prev.m.kind !== "go") {
        // "Et un rouleau ?" after "comment battre un fusil ?": the weapon stays on the same side, unless it is "avec un rouleau".
        const p = prev.m, was: Filter = "f" in p ? p.f : {}, { weapon, ...others } = m.f, side = weapon && !was.weapon && !this.mind.tagger.read(text).spans.some((s) => s.is.some(([k]) => k === "r.with")) ? (["foe", "ally"] as const).find((k) => was[k] && !m.f[k]) : undefined;
        const f = merge(was, side ? { ...others, [side]: weapon } : m.f);
        if (p.kind === "ask" && BY_RULE.includes(p.said.ask) && m.f.rule) return { m: { ...p, f, said: { ...p.said, slots: { ...p.said.slots, rule: m.f.rule } } }, nth: 0 };
        // "Et en Tour ?" after the maps to come: when it is.
        if (p.kind === "ask" && IN_TIME.includes(p.said.ask) && m.f.rule) return { m: { ...p, f, said: { ...p.said, ask: "when", slots: { rule: m.f.rule } } }, nth: 0 };
        // "Et sur mes dix derniers matchs ?" after "mes stats avec le .52": a question that takes no filter becomes its figure.
        if (p.kind === "ask" && !TAKES.has(p.said.ask) && !MORE_ASKS.includes(p.said.ask) && !IN_TIME.includes(p.said.ask)) return { m: { kind: "figure", frame: { kind: "stat", metric: "wr", agg: null, count: false }, f: merge(pickSlots(p.said), f), or: null, score: m.score }, nth: 0 };
        if (p.kind !== "more") return { m: { ...p, f } as Meant, nth: 0 };
      }
      // Alone, it is the results of these matches.
      return { m: { kind: "figure", frame: { kind: "stat", metric: "wr", agg: null, count: false }, f: m.f, or: null, score: m.score }, nth: 0 };
    }
    // "Et mes morts ?" after "mon taux de victoire en Tour ?": still in Tower Control.
    const linked = list(this.l.links ?? "").some((w) => text.startsWith(NO_SPACES.test(w) ? w : `${w} `));
    if (m.kind === "figure" && prev && "f" in prev.m && linked) return { m: { ...m, f: merge(prev.m.f, m.f) }, nth: 0 };
    if (m.kind !== "ask") return { m, nth: 0 };
    const { said } = m;
    if (said.ask === "yes" || said.ask === "no") return null;
    if (said.ask === "more" || (said.ask === "coachhow" && prev?.m.kind === "ask" && prev.m.said.ask === "howto")) {
      if (this.reading && this.reading.at < this.reading.lines.length) return { m, nth: 0 };
      return prev ? { m: prev.m, nth: prev.nth + 1 } : { m: { ...m, said: { ...said, ask: "help" } }, nth: 0 };
    }
    if (said.ask === "after") {
      const p = prev?.m.kind === "ask" ? prev.m.said : null;
      return p && IN_TIME.includes(p.ask) ? { m: { ...m, said: p.ask === "when" ? p : { ...said, ask: "next" } }, nth: ["next", "when"].includes(p.ask) ? prev!.nth + 1 : 0 } : { m: { ...m, said: { ...said, ask: "next" } }, nth: 0 };
    }
    if (said.ask === "prev" && prev?.m.kind === "ask" && prev.m.said.ask === "prev") return { m: prev.m, nth: prev.nth + 1 };
    // "Et en Zones ?" said as a sentence of its own.
    if (said.ask === "and") return prev ? this.follow({ kind: "more", f: { rule: said.slots.rule }, score: m.score }, prev) : { m: { ...m, said: { ...said, ask: "xp" } }, nth: 0 };
    // "Pourquoi ?" after a figure: why there. "Et ma pire map ?" too, but "ma pire map" is a question of its own.
    if ((["why", "tip"].includes(said.ask) || (linked && ["best", "worst"].includes(said.ask))) && !Object.keys(m.f).length && prev && "f" in prev.m) return { m: { ...m, f: keep(prev.m.f) }, nth: 0 };
    return { m, nth: 0 };
  }

  /** The answer to what SPLATS has just asked; null: it was about something else. */
  private async reply(a: Asked, text: string, o: { typed?: boolean; free?: string }): Promise<Turn | null> {
    const near = this.mind.known.find(text), ask = near && near.score >= 0.85 ? near.said.ask : null, nth = this.ordinal(text);
    if (a.q === "find" && nth) {
      this.asked = null;
      return await this.pickOne(Math.min(nth, a.n));
    }
    if (ask === "no") return this.asked = null, this.only("even", "noOk", {}, { ask: "no", closed: true });
    if (a.q === "how" && ask === "coachhow") return this.asked = null, this.how();
    if (a.q === "more" && ask === "more") return this.asked = null, this.readOn();
    if (ask !== "yes") return null;
    this.asked = null;
    if (a.q === "pause") return await this.old({ ask: "pause", slots: {}, text }, {}, 0);
    if (a.q === "back") return await this.old({ ask: "resume", slots: {}, text }, {}, 0);
    if (a.q === "more") return this.readOn();
    if (a.q === "how") return this.how();
    if (a.q === "open") return await this.open(a.page, {});
    if (a.q === "find") return await this.pickOne(1);
    if (a.q === "update") return this.update(true);
    if (a.q !== "guess") return null;
    const t = await this.act(a.m, 0, { ...o, text, sure: 1 });
    if (t) this.prev = { m: a.m, nth: 0, at: Date.now() };
    return t;
  }
  /** "Le premier", "le deux", "numéro trois". */
  private ordinal(text: string): number | null {
    const bare = spoken(text);
    for (const [n, s] of Object.entries(this.l.ordinals ?? {})) if (list(s).flatMap(ways).some((w) => w === bare)) return Number(n);
    const { spans, units } = this.mind.tagger.read(text), n = spans.find((s) => s.is.some(([k]) => k === "n")), acts = (s?: Span) => !!s?.is.some(([k]) => k === "go.open" || k === "go.click" || k === "v.play"), verb = spans[0]?.from === 0 && acts(spans[0]) ? spans[0] : null, end = VERB_LAST.test(text) ? spans.findLast(acts) : undefined;
    // "Ouvre le premier", "prends le deuxième".
    if (verb && verb.to < units.length) return this.ordinal(between(text, verb.to));
    if (end && end.from > 0) return this.ordinal(between(text, 0, end.from).replace(/[をのに을를]$/u, ""));
    return n && units.length <= n.to - n.from + 2 ? Number(n.is.find(([k]) => k === "n")![1]) : null;
  }

  // ---------------------------------------------------------------- doing it

  private async act(m: Meant, nth: number, o: { typed?: boolean; free?: string; sure?: number; text: string }): Promise<Turn | null> {
    try {
      if (m.kind === "ask") return await this.ask(m.said, m.f, nth, o);
      if (m.kind === "go") return await this.go(m.order, o);
      if (m.kind === "figure") {
        const talk = new FigureTalk(this.teller(), this.figures()), rank = m.frame.kind === "rank";
        if (!this.facts().rows.length) return this.only("even", "nothing", {}, { closed: true });
        this.subject = m.frame.kind === "rank" ? this.top(m.frame.by, m.frame.order, m.f, nth, m.frame.metric) : pickOf(m.f);
        return { parts: rank && nth ? talk.first(m.frame as never, m.f, nth) : talk.answer(m.frame, m.f, m.or), ask: `fig.${m.frame.metric}`, about: { metric: m.frame.metric, f: m.f, topics: rank ? [topicOf((m.frame as { by: string }).by)] : ["stats"] } };
      }
      if (m.kind === "page") return await this.show(m.entry, m.f);
    } catch (e) {
      // Nintendo or the network did not answer (friends, the top 500), or a page could not be read.
      this.app.log.warn("micro: no answer", e);
      return this.only("even", "later", {}, { closed: true });
    }
    return null;
  }

  private async ask(said: Said, f: Filter, nth: number, o: { typed?: boolean; sure?: number; text: string }): Promise<Turn | null> {
    const { ask } = said;
    if (ask.startsWith("do.")) return await this.press(ask.slice(3), o);
    if (ask === "more") return this.readOn();
    if (ask === "repeat") return this.lastParts.length ? { parts: this.lastParts, ask, closed: true } : this.only("even", "repeatNone", {}, { closed: true });
    if (ask === "coach") return this.lesson({ f });
    if (ask === "tip") return this.advice({ f });
    if (ask === "teambest" || ask === "teamworst") return await this.act({ kind: "figure", frame: { kind: "rank", by: "map", order: ask === "teambest" ? "best" : "worst", metric: "wr" }, f: { ...f, mode: "private" }, or: null, score: 1 }, nth, o);
    if (ask === "howto") {
      const own = topicsOf(o.text, this.l), named = { ...f, ...(said.slots.rule ? { rule: said.slots.rule } : {}) };
      // "Comment je la bats ?": the weapon, the map or the mode that was just named.
      const about: About = { f: Object.keys(named).length || own.metric || own.topics ? named : this.subject, ...own };
      return { parts: this.coach().howto(about), ask, closed: true };
    }
    if (ask === "coachhow") return this.how();
    if (ask === "coachdid") return { parts: this.coach().did(), ask, closed: true };
    if (ask === "upd") return this.update(false);
    if (MORE_ASKS.includes(ask)) {
      await this.app.schedules.refresh().catch(() => {});
      const r = await more(ask, said.slots, { app: this.app, id: this.app.accountId!, now: this.now(), t: this.teller(), g: this.figures(), f, nth });
      if (r?.ask === "open" && r.page) this.asked = { q: "open", page: r.page, until: Date.now() + ASKED_MS };
      if (r) return { parts: r.parts, ask, page: r.page, listen: r.ask === "open", about: { f: { ...f, ...pickSlots(said) }, topics: TOPICS[ask] } };
    }
    return await this.old(said, f, nth);
  }
  /** What the answer names: "how do I beat it?" is about that weapon. */
  private top(by: By, order: OrderOf, f: Filter, nth: number, metric: Metric = "wr"): Filter {
    const id = this.figures().rank(by, metric, order, f).list[nth]?.id;
    return id && ["map", "weapon", "foe", "rule"].includes(by) ? { ...pickOf(f), [by]: id } : {};
  }
  /** The questions of 1.9.1, with the player's own words for them (answers.ts). */
  private async old(said: Said, f: Filter, nth: number): Promise<Turn> {
    const c: Talk = { app: this.app, id: this.app.accountId!, now: this.now(), pick: this.pick, l: this.l, nth, paused: !!this.pause, mode: f.mode, ...(Object.keys(f).length ? { within: () => this.figures().select(f) } : {}) };
    // "How long have I been playing?" outside a session: since when they have had the game.
    const since = said.ask === "long" && !this.figures().sessions[0]?.current ? this.mind.page(said.text) : null;
    if (since && since.score > 0.8 && since.entry.page === "profile") return await this.show(since.entry, {});
    // The same questions about some matches only ("my worst map in Clam Blitz") are rankings.
    const as = RANKS[said.ask], about = Object.keys(f).filter((k) => f[k as keyof Filter] !== undefined);
    // "La semaine dernière, c'était comment ?": its results, not the last match.
    if ((said.ask === "last" || said.ask === "session") && (f.when && !["session", "lastsession"].includes(f.when) || f.n)) return (await this.act({ kind: "figure", frame: { kind: "stat", metric: "wr", agg: null, count: false }, f, or: null, score: 1 }, 0, { text: said.text }))!;
    if (as && about.length) return (await this.act({ kind: "figure", frame: { kind: "rank", by: as[0], order: as[1], metric: "wr" }, f, or: null, score: 1 }, nth, { text: said.text }))!;
    if (as) this.subject = this.top(as[0], as[1], f, nth);
    if (IN_TIME.includes(said.ask) || ["weapon", "play", "here", "hello"].includes(said.ask)) await this.app.schedules.refresh().catch(() => {});
    const r = await answer({ ...said, slots: { ...(f.rule ? { rule: f.rule } : {}), ...said.slots } }, c);
    if (r.ask) this.asked = { q: r.ask, until: Date.now() + ASKED_MS };
    const t: Turn = { parts: r.parts, ask: said.ask, listen: !!r.ask, about: { f: { ...f, ...pickSlots(said) }, topics: TOPICS[said.ask] }, closed: !TOPICS[said.ask] || !!r.ask };
    return r.act ? await this.after(r.act, t) : t;
  }
  private async after(a: Act, t: Turn): Promise<Turn> {
    const { app } = this;
    if (a.do === "pause") this.startPause(a.minutes);
    else if (a.do === "unpause") this.stopPause();
    else if (a.do === "note") app.repo.upsertReview(app.accountId!, a.key, a.session, "asked");
    else if (a.do === "volume" || a.do === "rate") {
      const v = app.settings().voice;
      await app.saveSettings({ voice: { ...v, [a.do]: v[a.do] + a.by } });
    } else if (a.do === "hush") {
      this.host.stop();
      this.hushUntil = Date.now() + HUSH_MS;
      return this.only("even", "hush", {}, { closed: true, after: "hush" });
    } else if (a.do === "talk") {
      this.hushUntil = 0;
      if (!app.settings().voice.on) await app.saveSettings({ voice: { ...app.settings().voice, on: true } });
    } else if (a.do === "sleep") return { ...t, after: "sleep" };
    else if (a.do === "open") return await this.open(a.page, {});
    return t;
  }

  // ---------------------------------------------------------------- the pages, read aloud

  /** What a page shows about it, with the filters of the question; then all the modes and seasons when there is nothing. */
  private async show(e: Entry, f: Filter): Promise<Turn> {
    if (!e.page) return this.only("even", "page.empty", {}, { ask: "page" });
    const page = weekOf(e.page, f), t = this.teller(), filter = this.pageFilter(f), names = this.names(f), tries: PageFilter[] = Object.keys(filter).length ? [filter, { ...filter, group: filter.group ?? "all", season: filter.season ?? "all" }] : [{}, { group: "all", season: "all" }];
    for (const x of tries) {
      const { blocks } = await this.pages.read(page, e.tab, x), b = findBlock(blocks, e);
      if (!b) continue;
      const lines = this.aloud.sentences(b, names, e.label);
      if (!lines.length) continue;
      const title = `${this.aloud.text(b.title)}${Object.keys(f).length ? ` ${t.where(f)}` : ""}`;
      return this.read(e.label ? lines : [title, ...lines], { ask: "page", page, about: { f, topics: PAGE_TOPICS[e.page.split("/")[0]] } });
    }
    return this.only("even", "page.empty", {}, { ask: "page", page });
  }
  /** The first sentences, then "shall I go on?". */
  private read(lines: string[], more: Partial<Turn> = {}): Turn {
    const l = lines.map((x) => (/[.!?…。！？]$/u.test(x) ? x : `${x}.`)), n = cutAt(l, 230), left = l.length - n;
    this.reading = left > 0 ? { lines: l, at: n } : null;
    if (left > 0) this.asked = { q: "more", until: Date.now() + ASKED_MS };
    return { parts: [...l.slice(0, n).map((text): Part => ({ text, mood: "even" })), ...(left > 0 ? [{ text: this.line("page.more"), mood: "even" } as Part] : [])], ask: "read", listen: left > 0, closed: left > 0, ...more };
  }
  private readOn(): Turn {
    const r = this.reading;
    if (!r || r.at >= r.lines.length) return this.reading = null, this.only("even", "page.end", {}, { closed: true });
    const n = cutAt(r.lines.slice(r.at), 230), part = r.lines.slice(r.at, r.at + n), at = r.at + n, end = at >= r.lines.length;
    this.reading = end ? null : { lines: r.lines, at };
    if (!end) this.asked = { q: "more", until: Date.now() + ASKED_MS };
    return { parts: [...part.map((text): Part => ({ text, mood: "even" })), { text: this.line(end ? "page.end" : "page.more"), mood: "even" }], ask: "read", listen: !end, closed: true };
  }
  /** What the filters name, as the pages write it: the rows about them come first. */
  private names(f: Filter): string[] {
    const d = this.ui(), t = this.teller();
    return [...(f.rule ? [d(`rules.${f.rule}`), d(`rulesShort.${f.rule}`)] : []), ...(f.map ? [t.stage(f.map)] : []), ...(f.foe ?? f.weapon ? [t.weapon((f.foe ?? f.weapon)!)] : [])].filter(Boolean);
  }
  /** The filters of a question, as the bar of the pages has them. */
  private pageFilter(f: Filter): PageFilter {
    const id = this.app.accountId!, seasons = f.when === "season" || f.when === "lastseason" ? listSeasons(this.app.repo, id, this.now()) : [];
    const group = !f.mode ? undefined : f.mode.startsWith("anarchy") ? "anarchy" : f.mode === "fest" ? "turf" : ["x", "turf", "private"].includes(f.mode) ? f.mode : "all", season = f.when === "season" ? seasons.find((s) => s.current)?.id : f.when === "lastseason" ? seasons.filter((s) => !s.current)[0]?.id : undefined;
    return Object.fromEntries(Object.entries({ group, sub: f.mode && ["anarchy_series", "anarchy_open", "fest"].includes(f.mode) ? f.mode : undefined, rule: f.rule, weaponId: f.weapon?.startsWith("class:") ? undefined : f.weapon, season }).filter(([, v]) => v));
  }

  // ---------------------------------------------------------------- driving SPLATS

  /** Gives the window an order and waits for what it did; null: no window, or no answer. */
  private order(what: WindowOrder, wait = WINDOW_MS): Promise<Record<string, unknown> | null> {
    const n = ++this.n;
    if (!this.host.window({ ...what, n })) return Promise.resolve(null);
    return new Promise((ok) => {
      const timer = setTimeout(() => (this.orders.delete(n), ok(null)), wait);
      this.orders.set(n, (b) => (clearTimeout(timer), this.orders.delete(n), ok(b)));
    });
  }
  shown(body: Record<string, unknown>): void {
    this.orders.get(Number(body.n))?.(body);
  }
  private async open(page: string, f: Filter, tab?: string): Promise<Turn> {
    const rows = this.facts().rows, last = [...rows].sort((a, b) => b.playedAt.localeCompare(a.playedAt))[0], s = this.figures().sessions[0], [name, key] = page.split("|");
    const to = name === "last" ? (last ? `match/${last.key}` : "history") : name === "session" ? (s ? `session/${s.id}` : "sessions") : weekOf(name, f), filter = this.pageFilter(f);
    const r = await this.order({ do: "open", page: to, tab: tab ?? (key ? this.ui()(key) : null), filter: Object.keys(filter).length ? filter : null });
    if (r) return this.only("up", r.unfiltered && f.rule ? "go.pageNoFilter" : "go.page", {}, { ask: "open", page: to, closed: true });
    this.host.show(to);
    return this.only("even", "go.opening", {}, { ask: "open", page: to, closed: true });
  }

  /** The simple orders: "descends", "ferme", "synchronise"... */
  private async press(what: string, o: { sure?: number }): Promise<Turn> {
    const { app } = this, closed = { closed: true, ask: `do.${what}` };
    if (what === "show") return this.host.show(), this.only("up", "go.opening", {}, closed);
    if (what === "sync") {
      const before = this.facts().rows.length;
      await app.sync?.syncNow();
      const n = this.facts().rows.length - before;
      return this.only("up", n > 0 ? "go.newMatches" : "go.synced", { n }, closed);
    }
    if (what === "backup") {
      const { writeLocalBackup } = await import("splats/backup/backup.ts");
      await writeLocalBackup(app.repo, app.paths, app.version);
      return this.only("up", "go.saved", {}, closed);
    }
    if (what === "update") return this.update(false);
    if (what === "replay") {
      const r = this.figures().rows.findLast((x) => x.replayCode), code = r?.replayCode;
      if (!code) return this.only("even", "go.noReplay", {}, closed);
      await this.order({ do: "copy", text: code });
      return this.only("up", "go.replay", { code: [...code.replaceAll("-", "")].join(" ") }, closed);
    }
    if (what === "recap") {
      const r = await this.post("/api/discord/test", {});
      return this.only(r.ok ? "up" : "even", r.ok ? "go.recap" : "go.noRecap", {}, closed);
    }
    if (what === "search") {
      const r = await this.order({ do: "search", q: "" });
      if (!r) return this.host.show(), this.only("even", "go.opening", {}, closed);
      return this.only("up", "find.what", {}, { ...closed, listen: true });
    }
    if (what === "read") {
      const r = await this.order({ do: "read" });
      const blocks = (r?.blocks ?? []) as Block[];
      if (!r) return this.only("even", "page.closed", {}, closed);
      const lines = blocks.flatMap((b, i) => {
        const s = this.aloud.sentences(b);
        return s.length || !i ? [this.aloud.text(b.title), ...s] : [];
      });
      return lines.length ? this.read(lines, { ask: "do.read", page: String(r.page ?? "") }) : this.only("even", "page.empty", {}, closed);
    }
    const r = await this.order({ do: what });
    if (!r) return this.host.window({ do: "ping" }) ? { parts: [], ask: `do.${what}`, closed: true } : this.only("even", "openNone", {}, closed);
    if (what === "numbers") return this.only("even", "go.numbers", {}, { ...closed, listen: true });
    if (what === "voice") return this.only("up", r.ok === false ? "go.noVoice" : "go.voice", {}, closed);
    // The window has moved: that is the answer. A word only when it could not.
    void o;
    return r.ok === false ? this.only("even", what === "next" || what === "prev" ? "go.noNext" : "go.cant", {}, closed) : { parts: [], ask: `do.${what}`, closed: true };
  }

  private async go(x: Order, o: { typed?: boolean; free?: string; sure?: number; text: string }): Promise<Turn> {
    const { app } = this, t = this.teller(), closed = { closed: true, ask: `go.${x.do}` };
    if (x.do === "open") return await this.open(x.page, x.f);
    if (x.do === "match") {
      const l = this.figures().rows.filter((r) => (x.f.mode === "private" || r.mode !== "private" || !Object.keys(x.f).length) && (!x.outcome || r.outcome === x.outcome) && (!x.f.rule || r.rule === x.f.rule) && (!x.f.map || r.stageId === x.f.map) && (!x.f.weapon || r.weaponId === x.f.weapon)), r = l.at(-1 - x.back);
      if (!r) return this.only("even", "go.noMatch", {}, closed);
      const done = await this.open(`match/${r.key}`, {}), key = `match.it.${r.outcome === "win" ? "win" : r.outcome === "loss" ? "loss" : "none"}`;
      return { ...done, parts: [...done.parts, t.part("even", key, { map: t.stage(r.stageId), rule: t.rule(r.rule) })] };
    }
    if (x.do === "history") {
      const l = this.figures().select(x.f).filter((r) => !x.outcome || r.outcome === x.outcome), done = await this.open("history", x.f);
      return { ...done, parts: [...done.parts, t.part("even", x.outcome === "loss" ? "go.losses" : x.outcome === "win" ? "go.wins" : "go.matches", { n: l.length, where: t.where(x.f) })] };
    }
    if (x.do === "filter" || x.do === "clear") {
      const r = await this.order(x.do === "clear" ? { do: "clear" } : { do: "filter", filter: this.pageFilter(x.f), all: x.all });
      if (!r) return this.only("even", "openNone", {}, closed);
      return r.ok === false ? this.only("even", "go.noFilter", {}, closed) : x.do === "clear" ? this.only("up", "go.clear", {}, closed) : this.only("up", "go.filtered", { what: this.aloud.text(String(r.what ?? t.where(x.f))) }, closed);
    }
    if (x.do === "click" || x.do === "number") {
      const r = await this.order(x.do === "click" ? { do: "click", name: this.written(x.name), free: this.rest(o.free, "go.click", x.name) } : { do: "number", nth: x.n });
      if (!r) return this.only("even", "openNone", {}, closed);
      return r.ok === false ? this.only("even", x.do === "click" ? "go.noButton" : "go.noNumber", {}, closed) : this.only("up", "go.ok", {}, closed);
    }
    if (x.do === "search") return await this.search(x.q, o.free);
    if (x.do === "set") return await this.set(x.what, x.on);
    if (x.do === "theme") {
      if (!x.theme) return this.only("even", "go.noTheme", {}, { ...closed, listen: true });
      await app.saveSettings({ theme: x.theme as "black" });
      await this.order({ do: "settings" });
      return this.only("up", "go.theme", { name: this.ui()(`settings.theme_${x.theme}`).toLocaleLowerCase(this.lang) }, closed);
    }
    if (x.do === "lang") {
      await app.saveSettings({ lang: x.lang as AppLang });
      await this.order({ do: "settings" });
      return this.only("up", "go.lang", {}, closed);
    }
    if (x.do === "goal") {
      const last = this.figures().rows.findLast((r) => r.mode === "x"), rule = (x.f.rule && x.f.rule !== "turf" ? x.f.rule : last?.rule) as Rule | undefined;
      if (!x.n || !rule) return this.only("even", "go.goalWhat", {}, { ...closed, listen: true });
      await this.post("/api/goals", { ...goalsOf(app.repo, app.accountId!), [rule]: x.n });
      await this.order({ do: "reload" });
      return this.only("up", "go.goal", { n: t.n0(x.n), rule: t.rule(rule) }, { ...closed, page: "xp" });
    }
    if (x.do === "mark") {
      const d = this.now(), name = (this.rest(o.free, "go.mark", x.name) ?? x.name).slice(0, 60), r = await this.post("/api/marks", { name: name.charAt(0).toLocaleUpperCase(this.lang) + name.slice(1), at: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` });
      if (!r.ok) return this.only("even", "later", {}, closed);
      await this.order({ do: "reload" });
      return this.only("up", "go.mark", { name }, { ...closed, page: "analysis/perf" });
    }
    return this.where(x.what);
  }

  /** The engine's own addresses, as the pages use them. */
  private async post(path: string, body: unknown): Promise<{ ok: boolean; data: unknown }> {
    const base = this.base();
    if (!base) return { ok: false, data: null };
    const r = await fetch(new URL(path, base), { method: "POST", headers: { "content-type": "application/json", "x-splats": "1" }, body: JSON.stringify(body) });
    return { ok: r.ok, data: await r.json().catch(() => null) };
  }
  private async set(what: string, on: boolean): Promise<Turn> {
    const { app } = this, st = app.settings(), closed = { closed: true, ask: "go.set" }, [a, b] = what.split(".");
    if (what === "presence") await app.saveSettings({ presence: { ...st.presence, on } });
    else if (what === "voice") await app.saveSettings({ voice: { ...st.voice, on } });
    else if (what === "coach") await app.saveSettings({ micro: { ...st.micro, coach: on ? 2 : 0 } });
    else if (a === "stop") await app.saveSettings({ stopLoss: { ...st.stopLoss, [b]: on } });
    else if (typeof (st as unknown as Record<string, unknown>)[what] === "boolean") await app.saveSettings({ [what]: on });
    else return this.only("even", "go.cant", {}, closed);
    await this.order({ do: "settings" }, 1500);
    return this.only("up", on ? "go.on" : "go.off", {}, closed);
  }
  private update(yes: boolean): Turn {
    const u = this.app.updater.status(), closed = { closed: true, ask: "upd" };
    if (!u.latest || (!u.installable && !this.app.updater.canRestart())) return this.only("up", "go.noUpdate", {}, closed);
    if (!yes) {
      this.asked = { q: "update", until: Date.now() + ASKED_MS };
      return this.only("up", "go.updateAsk", { v: u.latest.version }, { ...closed, listen: true });
    }
    void (async () => {
      await this.app.updater.install();
      if (this.app.updater.canRestart()) this.app.exitForUpdate?.();
    })().catch((e) => this.app.log.warn("micro: update", e));
    return this.only("up", "go.update", {}, closed);
  }

  // ---------------------------------------------------------------- the search

  /** "Cherche Manta Maria": in the window's search, which shows what it found and waits for "the first one". */
  async search(q: string, free?: string): Promise<Turn> {
    const closed = { closed: true, ask: "find" }, known = this.mind.tagger.read(q), named = known.spans.some((s) => s.is.some(([k]) => ["map", "weapon", "page", "rule"].includes(k)));
    // A name of the game is better heard with the list; anything else without it: a player, then, by how it sounds.
    const said = named ? this.properName(q) : this.bare(this.rest(free, "go.search", q) ?? q), what = named || !free ? said : alike(said, this.regulars()) ?? said, r = await this.order({ do: "search", q: what }, 6000);
    if (!r) return this.host.show(), this.only("even", "go.opening", {}, closed);
    const n = Number(r.total ?? 0), first = String((r.items as string[] | undefined)?.[0] ?? "");
    if (!n) return this.only("even", "find.none", { q: what }, closed);
    this.asked = { q: "find", n, until: Date.now() + ASKED_MS };
    return this.only("up", n === 1 ? "find.one" : "find.many", { n, name: first, q: what }, { ...closed, listen: true });
  }
  /** "Le joueur Kiri" is looked for as "Kiri". */
  private bare(q: string): string {
    const w = list(this.l.words?.["go.what"] ?? "").flatMap(ways).sort((a, b) => b.length - a.length).find((x) => q.startsWith(NO_SPACES.test(x) ? x : `${x} `));
    return w && q.length > w.length ? q.slice(w.length).trim() : q;
  }
  /** The players met more than once, the most often first: those who may be looked for by their name. */
  private regulars(): string[] {
    const { repo, accountId: id } = this.app;
    return [...repo.teams(id!).flatMap((t) => t.members.map((m) => m.name)), ...(repo.db.prepare("SELECT name FROM players WHERE account_id = ? AND is_self = 0 GROUP BY name HAVING COUNT(*) > 1 ORDER BY COUNT(*) DESC LIMIT 2000").all(id!) as { name: string }[]).map((x) => x.name)];
  }
  /** What goes with an order, in what was heard without the list: "ajoute un repère nouveau pavé" → "nouveau pavé". */
  private rest(free: string | undefined, order: string, q: string): string | undefined {
    if (!free) return undefined;
    if (NO_SPACES.test(free)) {
      const s = free.replaceAll(" ", ""), w = list(this.l.words?.[order] ?? "").flatMap(ways).map((x) => x.replaceAll(" ", "")).sort((a, b) => b.length - a.length).find((x) => s.includes(x));
      return (w ? s.slice(s.indexOf(w) + w.length) || s.slice(0, s.indexOf(w)).replace(/[をでにはが을를]$/u, "") : s) || undefined;
    }
    const s = ` ${free} `;
    for (const w of list(this.l.words?.[order] ?? "").flatMap(ways).sort((a, b) => b.length - a.length)) {
      const i = s.indexOf(` ${w} `);
      // The order comes last in some languages.
      if (i >= 0) return s.slice(i + w.length + 2).trim() || s.slice(0, i).trim() || undefined;
    }
    return free.split(" ").slice(-q.split(" ").length).join(" ");
  }
  private properName(q: string): string {
    const s = this.mind.tagger.read(q).spans.flatMap((x) => x.is).find(([k, v]) => (k === "map" || k === "weapon") && !v.startsWith("class:")), t = this.teller();
    const name = s && (s[0] === "map" ? t.stage(s[1]) : t.weapon(s[1], q));
    // A name the game has not given yet in this language: as it was said.
    return name && name !== s![1] ? name : q;
  }
  private async pickOne(n: number): Promise<Turn> {
    const r = await this.order({ do: "pick", nth: n }), closed = { closed: true, ask: "find" };
    return r && r.ok !== false ? this.only("up", "find.opened", { name: String(r.name ?? "") }, closed) : this.only("even", "openNone", {}, closed);
  }

  /** "Où est-ce que je change le thème ?": the settings by their names and what they explain, then the pages. */
  private where(what: string): Turn {
    const d = this.ui(), cut = (s: string) => new Set(this.mind.tagger.read(spoken(s)).units.filter((u) => this.mind.reader.weight(u) === 1)), q = cut(what), closed = { closed: true, ask: "where" };
    // "Exporte" is in "export", and the other way round.
    const like = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a))), holds = (l: Set<string>, w: string) => [...l].some((x) => like(x, w));
    let best: { page: string; name: string; in: string } | null = null, top = 0;
    for (const x of SETTINGS as { section: string; key: string; help?: string; vars?: Record<string, string> }[]) {
      const name = d(x.key, x.vars), mine = cut(name), help = x.help ? cut(d(x.help, x.vars)) : new Set<string>(), hit = [...q].reduce((a, w) => a + (holds(mine, w) ? 1 : holds(help, w) ? 0.45 : 0), 0), score = hit / Math.max(1, q.size) + (mine.size && [...mine].every((w) => holds(q, w)) ? 0.3 : 0);
      if (score > top) top = score, best = { page: `settings/${x.section}`, name, in: this.teller().pair(d("settings.title"), d((SECTIONS as { id: string; key: string }[]).find((s) => s.id === x.section)!.key)) };
    }
    if (best && top >= 0.6) {
      this.asked = { q: "open", page: best.page, until: Date.now() + ASKED_MS };
      return this.only("up", "where", { page: best.in, name: best.name }, { ...closed, listen: true, page: best.page });
    }
    // A page by its name ("mes builds"), else what one of them shows.
    const named = this.mind.tagger.read(what).spans.flatMap((s) => s.is).find(([k, v]) => k === "page" && !["last", "session"].includes(v))?.[1].split(/[|#]/)[0];
    if (named) {
      this.asked = { q: "open", page: named, until: Date.now() + ASKED_MS };
      return this.only("up", "where.page", { page: this.pageName(named) }, { ...closed, listen: true, page: named });
    }
    const m = this.mind.mean(what), page = m?.kind === "page" && m.score >= 0.6 && m.entry.page ? m.entry : null;
    if (!page) return this.only("even", "where.none", {}, closed);
    this.asked = { q: "open", page: page.page, until: Date.now() + ASKED_MS };
    return this.only("up", "where", { page: this.pageName(page.page), name: this.aloud.text(page.title) }, { ...closed, listen: true, page: page.page });
  }

  /** "analysis/builds" is "Analyse, Builds": the names of the menu and of the page's tab. */
  private pageName(page: string): string {
    const [view, tab] = page.split("/"), d = this.ui(), own: Record<string, string> = { profile: "profile.title", achievements: "ach.title", settings: "settings.title", studio: "studio.title", prep: "prep.title", week: "week.title", series: "modes.anarchy_series" };
    const name = d(`nav.${view}`) || d(own[view] ?? "") || view, sub = tab ? d(`analysis.tab${tab.charAt(0).toUpperCase()}${tab.slice(1)}`) || d((SECTIONS as { id: string; key: string }[]).find((s) => view === "settings" && s.id === tab)?.key ?? "") : "";
    return sub ? this.teller().pair(name, sub) : name;
  }

  // ---------------------------------------------------------------- the coach

  /** Its word after an answer: now and then, about the same thing, never twice in a row. */
  private advise(t: Turn, m: Meant): Turn {
    const level = this.app.settings().micro.coach;
    if (!level || t.closed || t.listen || !t.about || !t.parts.length || m.kind === "go" || Date.now() - this.advised < 20_000 || this.random() > (level === 2 ? 0.6 : 0.22)) return t;
    const c = this.coach(), one = this.random() < 0.72 ? c.one(t.about) : null, pro = one ? null : c.pro(t.about);
    if (!one && !pro) return t;
    this.advised = Date.now();
    if (one) this.lastAdvice = { how: one.remark.how, vars: one.remark.vars, about: { metric: one.remark.metric, f: one.remark.f, topics: one.remark.topics } };
    else this.lastAdvice = null;
    return { ...t, parts: [...t.parts, ...(pro ? [{ mood: "even", text: this.line("pro.link") } as Part] : []), one?.part ?? pro!] };
  }
  private lesson(about: About): Turn {
    const { parts, remark } = this.coach().lesson(about);
    if (remark) {
      this.lastAdvice = { how: remark.how, vars: remark.vars, about: { metric: remark.metric, f: remark.f, topics: remark.topics } };
      this.asked = { q: "how", until: Date.now() + ASKED_MS };
    }
    return { parts, ask: "coach", closed: true, listen: !!remark };
  }
  /** "Un conseil ?": the one that matters most now, and how to follow it if they want. */
  private advice(about: About): Turn {
    const asked = Object.keys(about.f ?? {}).length > 0, one = this.coach().one(asked ? about : {}) ?? (asked ? this.coach().one({}) : null);
    if (!one) return this.lesson(about);
    this.lastAdvice = { how: one.remark.how, vars: one.remark.vars, about: { metric: one.remark.metric, f: one.remark.f, topics: one.remark.topics } };
    this.asked = { q: "how", until: Date.now() + ASKED_MS };
    return { parts: [one.part], ask: "tip", closed: true, listen: true };
  }
  private how(): Turn {
    const c = this.coach(), a = this.lastAdvice, out = c.how(a ?? undefined), pro = a ? c.pro(a.about) : null;
    return { parts: [...out, ...(pro && this.random() < 0.6 ? [pro] : [])], ask: "coachhow", closed: true };
  }
  /** A word on the match that has just ended: only something new, and only now and then. */
  afterMatch(): Part[] {
    const level = this.app.settings().micro.coach;
    if (!level || !this.app.accountId || this.hushed() || this.random() > (level === 2 ? 0.5 : 0.18)) return [];
    this.prepare();
    const one = this.coach().one({ topics: ["session", "stats", "loss", "luck", "fatigue"] });
    if (!one || one.remark.weight < 0.6) return [];
    this.lastAdvice = { how: one.remark.how, vars: one.remark.vars, about: { metric: one.remark.metric, topics: one.remark.topics } };
    return [one.part];
  }

  // ---------------------------------------------------------------- breaks, silence

  private startPause(minutes: number): void {
    this.stopPause();
    const over = async () => {
      this.pause = null;
      await this.app.schedules.refresh().catch(() => {});
      const now = await this.old({ ask: "now", slots: {}, text: "" }, {}, 0);
      this.asked = { q: "back", until: Date.now() + ASKED_MS };
      this.onTurn({ parts: [{ text: this.line("pauseOver", { n: minutes }), mood: "up" }, ...now.parts.slice(0, 1)], ask: "pauseOver", listen: true });
    };
    this.pause = { until: Date.now() + minutes * 60_000, timer: setTimeout(() => void over().catch((e) => this.app.log.warn("micro: end of the break", e)), minutes * 60_000) };
  }
  private stopPause(): void {
    if (this.pause) clearTimeout(this.pause.timer);
    this.pause = null;
  }
  get pauseUntil(): string | null {
    return this.pause ? new Date(this.pause.until).toISOString() : null;
  }
  hushed = () => Date.now() < this.hushUntil;
  sessionOver(): void {
    this.hushUntil = 0;
  }
  offerBreak(): Part[] {
    if (this.pause) return [];
    this.asked = { q: "pause", until: Date.now() + ASKED_MS };
    return [{ text: this.line("askPause", { n: 5 }), mood: "even" }];
  }
  close(): void {
    this.stopPause();
    this.pages.close();
    for (const f of [...this.orders.values()]) f(null);
  }
}

/** The new filters take the place of those of the same kind; two times do not add up. */
export function merge(a: Filter, b: Filter): Filter {
  const f: Filter = { ...a, ...b };
  if (b.when) delete f.n;
  if (b.n) delete f.when;
  if (b.when || b.n) delete f.after;
  return f;
}
const keep = ({ rule, map, weapon, mode, foe }: Filter): Filter => Object.fromEntries(Object.entries({ rule, map, weapon, mode, foe }).filter(([, v]) => v));
const pickSlots = ({ slots: { rule, map, weapon } }: Said): Filter => Object.fromEntries(Object.entries({ rule, map, weapon }).filter(([, v]) => v));
/** What the next question may refer to. */
const remembered = (m: Meant, t: Turn) => m.kind !== "go" && !(m.kind === "ask" && /^(do\..+|repeat|louder|softer|faster|slower|hush|talk|thanks|hello|how|who|yes|no|more)$/.test(m.said.ask)) && !!t.parts.length;
const pickOf = ({ rule, map, weapon, foe }: Filter): Filter => Object.fromEntries(Object.entries({ rule, map, weapon, foe }).filter(([, v]) => v));
const RANKS: Record<string, [By, OrderOf]> = { best: ["map", "best"], worst: ["map", "worst"], arsenal: ["weapon", "best"], foe: ["foe", "worst"], mate: ["mate", "best"] };
const topicOf = (by: string): Topic => (({ map: "map", weapon: "weapon", rule: "rule", foe: "foe", ally: "foe", hour: "fatigue", day: "fatigue", build: "build" } as Record<string, Topic>)[by] ?? "stats");
/** Answers that name players; questions that do something, or only talk: not for the model to look up. */
const PEOPLE = ["met", "mate", "lastmates", "lasttop", "teamkills", "teamdeaths", "teamsafe", "teamspecials", "teampaint", "teamopps", "team"];
const DOES = ["friends", "pause", "resume", "note", "repeat", "louder", "softer", "faster", "slower", "hush", "talk", "sleep", "open", "hello", "thanks", "how", "who", "praise", "insult", "joy", "rage", "joke", "weather", "robot", "taste", "bye", "yes", "no", "and", "help", "coach", "coachhow", "coachdid", "tip", "howto", "upd", "more"];
/** What gains from being said in other words: figures and advice. Not the maps of the moment (quicker without), nor a page that is read. */
const worthThinking = (m: Meant, t: Turn): boolean => m.kind === "figure" || (m.kind === "ask" && !IN_TIME.includes(m.said.ask) && m.said.ask !== "friends" && !t.listen && !t.after && (["coach", "tip", "howto", "coachhow", "luck", "tired", "rage"].includes(m.said.ask) || !!t.about?.topics?.length));
const TOPICS: Record<string, Topic[]> = {
  xp: ["xp"], peak: ["xp"], goal: ["xp"], ghost: ["xp"], top: ["xp"], session: ["session"], last: ["stats", "session"], today: ["session"], yesterday: ["session"], week: ["session"], month: ["session"], best: ["map"], worst: ["map"], map: ["map"], here: ["map", "rotation"], now: ["rotation", "map"], next: ["rotation"], play: ["rotation"],
  weapon: ["weapon"], arsenal: ["weapon"], with: ["weapon"], foe: ["foe"], why: ["loss"], better: ["stats"], streak: ["session"], lastfoes: ["foe"], prev: ["session"], build: ["build"], bestbuild: ["build"], bestsession: ["session"], worstsession: ["fatigue", "session"], sessions: ["session", "fatigue"], long: ["fatigue", "session"], forecast: ["session"], defis: ["challenge"], ach: ["challenge"], stars: ["weapon"], at: ["rotation"], whenmap: ["map"],
};
const PAGE_TOPICS: Record<string, Topic[]> = { sessions: ["session", "fatigue"], session: ["session"], xp: ["xp"], maps: ["map"], analysis: ["stats", "loss"], match: ["stats"], rotations: ["rotation"], week: ["session"] };
/** "Comment faire moins de morts ?": the figure it is about. */
function topicsOf(text: string, l: Speech): Partial<About> {
  const has = (k: string) => list(l.words?.[k] ?? "").flatMap(ways).some((w) => (NO_SPACES.test(w) ? text.includes(w) : ` ${text} `.includes(` ${w} `)));
  const metric = (["death", "kill", "special", "paint"] as const).find((m) => has(`m.${m}`));
  return metric ? { metric } : /éch|warm|aufw|calent|riscald/.test(text) ? { topics: ["session"] } : /replay|revoir/.test(text) ? { topics: ["review"] } : {};
}
/** The weekly report of last week is a page of its own. */
function weekOf(page: string, f: Filter): string {
  if (!page.startsWith("week/")) return page;
  const to: Partial<Record<NonNullable<Filter["when"]>, string>> = { day: "day-0", yesterday: "day-1", week: "week-0", lastweek: "week-1", month: "month-0", lastmonth: "month-1", season: "season-0", lastseason: "season-1" };
  return f.when && to[f.when] ? `week/${to[f.when]}` : page;
}
const findBlock = (blocks: Block[], e: Entry): Block | null => {
  const same = blocks.filter((b) => b.title === e.title);
  // Its title changes with what it shows ("mer. 23 déc."): the one that has the line, or whose first words are the same.
  return (e.label ? same.find((b) => b.lines.some((l) => l[0] === e.label)) ?? blocks.find((b) => b.lines.some((l) => l[0] === e.label)) : null) ?? same[0] ?? blocks.find((b) => b.title.split(" ").slice(0, 2).join(" ") === e.title.split(" ").slice(0, 2).join(" ")) ?? null;
};
/** How many sentences make about `most` letters. */
function cutAt(l: string[], most: number): number {
  let n = 0, sum = 0;
  while (n < l.length && (n < 2 || sum + l[n].length <= most)) sum += l[n++].length;
  // Never "shall I go on?" for one short sentence more.
  return l.length - n === 1 && l[n].length < 90 ? l.length : n;
}
