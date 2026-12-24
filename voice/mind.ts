// What a sentence means (1.9.2), whatever it asks for: a sentence SPLATS knows by heart (understand.ts), an order (drive.ts),
// a figure (meaning.ts), the maps of a time to come, or what one of its pages shows (pages.ts). Each reading says how much
// of the sentence it explains; the best one wins. Pure.
import { type Order, readOrder } from "./drive.ts";
import { type Filter, type Frame, Reader, type Reading } from "./meaning.ts";
import { Atlas, type Entry } from "./pages.ts";
import type { AppLang } from "splats/lang.ts";
import { between, list, type Named, NO_SPACES, pieces, type Said, sentences, shortNames, type Slots, type Speech, spoken, Understanding, VERB_LAST, ways } from "./understand.ts";
import { type Span, Tagger, units } from "./words.ts";

export type Meant =
  | { kind: "ask"; said: Said; f: Filter; score: number }
  | { kind: "figure"; frame: Frame; f: Filter; or: Filter | null; score: number }
  | { kind: "go"; order: Order; score: number }
  | { kind: "page"; entry: Entry; f: Filter; score: number }
  /** Only filters ("et en Tour ?", "la semaine dernière"): the question before, on other matches. */
  | { kind: "more"; f: Filter; score: number };
export type Names = { maps: Named[]; weapons: Named[]; /** Every weapon met, on both sides. */ met?: Named[]; abilities?: Named[]; /** The ranks of the achievements, as the pages name them. */ tiers?: Named[] };

/** The sentences that take the filters said with them ("mon record de kills" + "en Tour"). */
export const TAKES = new Set(["best", "worst", "arsenal", "foe", "mate", "worstmate", "bestday", "why", "tip", "better", "xp", "peak", "goal", "ghost", "top", "coach", "now", "next", "prev", "lastplayed", "lastscore", "sessions", "bestsession", "worstsession", "first", "build", "bestbuild", "last", "serieswon", "promos", "fest", "challenge", "lasttop", "lossways", "factors", "kotime", "patch", "meta", "lastxp", "teambest", "teamworst", "lastmedals", "howto", "rank", "weapon", "perday", "strong", "peakwhen"]);
/** Those that can be about a time: "how many sessions last week". */
const TIMED = new Set(["sessions", "bestsession", "worstsession", "longsession", "serieswon", "promos", "lastxp", "first", "teamsets", "lossways", "factors", "kotime", "missed"]);
/** What a filter is, among the pieces of a sentence. */
const isFilter = ([k, v]: [string, string]) => ["rule", "map", "weapon", "mode", "last.n", "after.n"].includes(k) || (k.startsWith("w.") && v === "");
const isTime = ([k, v]: [string, string]) => k === "last.n" || (k.startsWith("w.") && v === "");

export class Mind {
  readonly known: Understanding;
  readonly said: Said[];
  readonly reader: Reader;
  readonly tagger: Tagger;
  private atlas: Atlas | null = null;
  readonly topics: Record<string, string[]>;
  /** Every way of naming the maps and the weapons. */
  readonly called: { map: string[]; weapon: string[] };
  private leads: string[][];
  /** The small words around a filter, as SPLATS writes them itself: "in" before a rule, "で" after a map. */
  private joints: { before: Set<string>; after: Set<string> };
  constructor(readonly l: Speech, { maps, weapons, met = weapons, abilities = [], tiers = [] }: Names, lang?: AppLang) {
    // The same weapon may have several ids in the game's text: the player's, then the first one.
    const have = new Set(weapons.map((w) => w.name));
    met = met.filter((m) => !have.has(m.name) && have.add(m.name));
    const more: { kind: string; value: string; way: string }[] = [], put = (kind: string, all: Record<string, string> = {}) => {
      for (const [value, s] of Object.entries(all)) for (const way of list(s).flatMap(ways)) more.push({ kind, value, way });
    };
    put("page", l.pages);
    put("setting", l.settings);
    put("themeName", l.themes);
    put("lang", l.langs);
    put("big", l.big);
    for (const a of abilities) if (spoken(a.name)) more.push({ kind: "ability", value: a.id, way: spoken(a.name) });
    this.tagger = new Tagger(l, maps, [...weapons, ...met], more, lang);
    this.reader = new Reader(this.tagger, l);
    const around = (keys: string[], side: 0 | 1) => new Set(keys.flatMap((k) => units((l.say[`f.${k}`] ?? "").split("{v}")[side]?.replace(/[^\p{L}\p{M}' ]+/gu, "") ?? "", this.tagger.same)));
    this.joints = { before: around(["rule", "map", "weapon", "mode", "foe"], 0), after: around(["rule", "map", "weapon", "mode"], 1) };
    this.leads = list(l.leads ?? "").flatMap(ways).map((x) => units(x, this.tagger.same)).sort((a, b) => b.length - a.length);
    const common = new Set(Object.values(l.ask).join(" ").split(/[^\p{L}\p{M}'-]+/u)), own = (all: Named[], more: Record<string, string> = {}) => [...new Set([...[...shortNames(all, common, l).values()].flat(), ...Object.values(more).flatMap(list).flatMap(ways)])];
    this.called = { map: own(maps), weapon: own([...weapons, ...met], l.classes) };
    this.said = sentences(l, maps, weapons, abilities, tiers);
    this.known = new Understanding(l, this.said);
    /** The other ways of saying a page's titles, in this language. */
    this.topics = Object.fromEntries(Object.entries(l.topics ?? {}).map(([title, s]) => [title, list(s).flatMap(ways)]));
  }
  /** A map, a mode, a weapon...: a filter or a row of a page, not something to ask for. */
  isName(name: string): boolean {
    const { units, spans } = this.tagger.read(spoken(name));
    return spans.length === 1 && spans[0].to - spans[0].from === units.length && spans[0].is.some(isFilter);
  }
  /** A word of the game or of its questions ("Tower", "week"), whoever took it as a name. */
  isWord = (s: string): boolean => this.tagger.read(spoken(s)).spans.length > 0 || this.reader.weight(spoken(s)) < 1;
  /** What the pages have to say, once they have been read. */
  learn(entries: Entry[]): void {
    this.atlas = new Atlas(entries, (s) => units(s.replace(/[^\p{L}\p{M}\p{N}' -]+/gu, " ").trim(), this.tagger.same), (w) => this.reader.weight(w) < 1);
  }

  private starts: Set<string> | null = null;
  /** Whether it begins as something said to SPLATS does: ordinary talk seldom does. */
  opens(text: string): boolean {
    const first = (s: string) => units(s, this.tagger.same)[0];
    this.starts ??= new Set([...this.said.map((s) => first(s.text)), ...this.leads.map((l) => l[0]), ...list(this.l.words?.["go.open"] ?? "").flatMap(ways).map(first), ...(this.l.turns ?? []).flatMap((t) => ways(t)).filter((t) => !t.startsWith("{")).map(first)]);
    return this.starts.has(first(text) ?? "");
  }
  /** What a page shows that is closest to it. */
  page = (text: string) => this.atlas?.find(units(text, this.tagger.same).slice(this.lead(units(text, this.tagger.same)))) ?? null;

  mean(text: string): Meant | null {
    const r = this.reader.read(text), spans = this.tagger.read(text).spans, whole = this.asked(text, spans), hasFilter = Object.keys(r.f).length > 0, out: { m: Meant; at: number }[] = [];
    const add = (m: Meant, at: number) => out.push({ m, at });
    // Close enough to a sentence, it is that one; from afar, what the pieces say is worth more.
    const near = (score: number) => (score >= 0.9 ? score : score - (0.9 - score) * 0.6);
    if (whole) add({ kind: "ask", said: whole.said, f: r.f, score: whole.score }, near(whole.score));
    // The same without its filters: "ma pire map" in "ma pire map en palourdes".
    if (hasFilter && r.bare.some((w) => this.reader.weight(w) === 1)) {
      const bare = this.asked(this.without(text, r), spans);
      if (bare) add({ kind: "ask", said: { ...bare.said, slots: { ...bare.said.slots, ...(r.f.rule ? { rule: r.f.rule } : {}) } }, f: r.f, score: bare.score }, near(bare.score) * (TAKES.has(bare.said.ask) ? 0.97 : 0.9));
    }
    // Or without its time only: "combien de séries j'ai gagnées cette saison".
    if (r.f.when || r.f.n) {
      const timeless = this.closest(this.without(text, r, isTime));
      if (timeless && TIMED.has(timeless.said.ask)) add({ kind: "ask", said: timeless.said, f: r.f, score: timeless.score }, near(timeless.score) * 0.965);
    }
    // "Comment battre un chargeur ?", "on fait quoi à trois contre quatre ?": how to, about whatever is named.
    const how = r.spans.find((s) => s.is.some(([k]) => k === "v.howto" || k === "v.beat")), moment = r.spans.some((s) => s.is.some(([k]) => k.startsWith("s."))), to = how && (moment || how.from <= this.lead(r.units) + 1 || NO_SPACES.test(text)) ? this.covered(r) : 0;
    if (to > 0.6 && (Object.keys(r.f).some((k) => k !== "when" && k !== "n") || r.frame || moment)) add({ kind: "ask", said: { ask: "howto", slots: r.f.rule ? { rule: r.f.rule } : {}, text }, f: r.f, score: to }, to * 0.99);
    const go = readOrder(text, r, spans, this.reader.weight);
    if (go) add({ kind: "go", order: go.order, score: go.score }, go.score * 0.98);
    if (r.frame) add({ kind: "figure", frame: r.frame, f: r.f, or: r.or, score: r.score }, r.score * 0.97);
    // "And my matches?" after a figure: how many.
    const games = !r.frame && r.spans.find((s) => s.is.some(([k]) => k === "m.game"));
    if (games && list(this.l.links ?? "").some((w) => text.startsWith(NO_SPACES.test(w) ? w : `${w} `)) && r.units.every((u, i) => this.reader.weight(u) < 1 || (i >= games.from && i < games.to))) add({ kind: "figure", frame: { kind: "stat", metric: "game", agg: null, count: true }, f: r.f, or: null, score: 0.9 }, 0.9);
    // "My XP in Tower Control": where it stands; what was won or lost says so, or names a time.
    if (r.frame?.kind === "stat" && r.frame.metric === "xp" && !r.frame.agg && !r.f.when && !r.f.n && !r.spans.some((s) => s.is.some(([k]) => k === "m.win" || k === "m.loss"))) add({ kind: "ask", said: { ask: "xp", slots: r.f.rule ? { rule: r.f.rule } : {}, text }, f: r.f, score: r.score }, r.score * 0.98);
    const time = this.time(r);
    if (time) add({ kind: "ask", said: { ask: "at", slots: time.slots, text }, f: r.f, score: time.score }, time.score * 0.99);
    // A page: the whole question first ("depuis le début du jeu" may be in the title), then without its filters.
    const lead = this.lead(r.units), a = this.atlas?.find(r.units.slice(lead)) ?? null, b = hasFilter ? this.atlas?.find(r.bare.slice(this.lead(r.bare))) ?? null : null, page = a && b ? (b.score > a.score + 0.02 ? b : a) : a ?? b;
    if (page) add({ kind: "page", entry: page.entry, f: page === a && a.by === "topic" && a.score > 0.9 ? {} : r.f, score: page.score }, page.score * (page.by === "topic" && page.score > 0.97 ? 0.985 : { topic: 0.95, title: 0.92, label: 0.9 }[page.by]) * (page.by === "topic" || !r.frame ? 1 : page.by === "label" ? 0.7 : 0.8));
    if (hasFilter && !r.frame && !(go && go.score > 0.85) && r.bare.every((w) => this.reader.weight(w) < 1)) add({ kind: "more", f: r.f, score: 0.95 }, 0.93);
    return out.sort((x, y) => y.at - x.at)[0]?.m ?? null;
  }

  /** The sentence it is closest to, with or without its opening ("raconte-moi mon dernier match"). */
  private closest(text: string, skip?: string) {
    const a = this.known.find(text, skip), n = this.lead(units(text, this.tagger.same)), b = n ? this.known.find(between(text, n), skip) : null;
    return a && b ? (b.score > a.score ? b : a) : a ?? b;
  }
  /** "C'est quoi le bilan de la saison ?" has all the words of "ouvre le bilan de la saison", but orders nothing. The name of
      a page alone ("mes builds") still opens it, unless something else is said that way ("mes badges"). */
  private asked(text: string, spans: Span[]) {
    const best = this.closest(text), opens = spans.some((s) => s.is.some(([k]) => k === "go.open"));
    // "Ouvre le premier" is what a search has found, not the first of the top 500.
    if (best?.said.ask === "first" && opens) return this.closest(text, "first");
    if (best?.said.ask !== "open" || spans.some((s) => s.is.some(([k]) => ["go.open", "go.set", "go.on"].includes(k)))) return best;
    const other = this.closest(text, "open");
    return this.lead(units(text, this.tagger.same)) || best.said.slots.page?.startsWith("week/") || (other?.score ?? 0) >= best.score ? other : best;
  }
  /** How many words only open the question ("c'est quoi", "est-ce que"). */
  private lead(u: string[]): number {
    const w = this.leads.find((l) => l.length < u.length && l.every((x, i) => x === u[i]));
    return w?.length ?? 0;
  }
  /** "Il y a quoi ce soir ?", "les maps à 21 heures", "Tour demain matin ?": the maps of a time to come. */
  private time(r: Reading): { slots: Slots; score: number } | null {
    const { spans } = r, one = (k: string) => spans.find((s) => s.is.some(([x]) => x === k)), value = (k: string) => one(k)?.is.find(([x]) => x === k)?.[1];
    const at = one("t.at"), later = one("t.in"), tomorrow = one("t.tomorrow"), tonight = one("t.tonight"), rot = one("rot"), about = rot ?? one("rule") ?? one("mode") ?? one("b.map") ?? one("b.rule");
    const alone = (at || later || tomorrow) && r.bare.every((w, i) => this.reader.weight(w) < 1 || spans.some((s) => s.is.some(([k]) => k.startsWith("t.")) && r.units.slice(s.from, s.to).includes(r.bare[i])));
    if (!(about || alone) || !(at || later || tomorrow || tonight) || spans.some((s) => s.is.every(([k]) => k.startsWith("m.") || k.startsWith("o.") || k === "q.count"))) return null;
    if (!rot && !one("b.map") && !one("b.rule") && tonight && !tomorrow && !at) return null;
    const part = ["morning", "afternoon", "evening", "night"].find((k) => one(`w.${k}`)) ?? (one("t.morning") ? "morning" : tonight ? "evening" : tomorrow && !at ? "tomorrow" : undefined);
    const slots: Slots = { ...(at ? { n: Number(value("t.at")) } : {}), ...(later ? { in: Number(value("t.in")) } : {}), part: at ? (tomorrow ? "tomorrow" : undefined) : part, ...(tomorrow ? { day: "tomorrow" } : {}) };
    const used = spans.filter((s) => s === at || s === later || s === tomorrow || s === tonight || s === rot || s === about || s.is.some((x) => isFilter(x) || x[0].startsWith("t.") || x[0].startsWith("w.")));
    let got = 0, sum = 0;
    r.units.forEach((u, i) => {
      const w = this.reader.weight(u);
      sum += w;
      if (used.some((s) => i >= s.from && i < s.to)) got += w;
    });
    return { slots, score: got / sum };
  }
  /** How much of what counts in a sentence is known, whatever it is (0 to 1). */
  private covered(r: Reading): number {
    let got = 0, sum = 0;
    r.units.forEach((u, i) => {
      const w = this.reader.weight(u);
      sum += w;
      if (r.spans.some((s) => i >= s.from && i < s.to)) got += w;
    });
    return sum ? got / sum : 0;
  }
  /** The sentence as it was heard, less the words of its filters. */
  private without(text: string, r: Reading, what: (x: [string, string]) => boolean = isFilter): string {
    const words = pieces(text), { before, after } = this.joints, gone = new Set<number>();
    for (const s of r.spans.filter((s) => s.is.some(what))) {
      let { from, to } = s;
      while (from > 0 && before.has(r.units[from - 1])) from--;
      while (VERB_LAST.test(text) && to < words.length && after.has(r.units[to])) to++;
      for (let i = from; i < to; i++) gone.add(i);
    }
    const left = words.filter((_, i) => !gone.has(i));
    return NO_SPACES.test(text) ? left.join("") : left.join(" ").replace(/' /g, "'").replace(/ (en|sur|avec|contre|le|la|les|au|du|de|depuis|since|seit|desde|sinds)$/u, "").trim();
  }
}
