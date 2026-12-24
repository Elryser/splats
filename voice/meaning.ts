// What a free question asks for (1.9.2), from its pieces (words.ts): a figure ("combien de morts en moyenne en zones"), or
// which map, weapon, hour, player... comes first ("sur quelle map je meurs le plus"), and on which matches. Pure.
import type { Rule } from "splats/types.ts";
import { type Agg, type By, type Metric, type ModeKey, type Order, type Span, type Tagger, units, type When } from "./words.ts";
import { list, NO_SPACES, type Speech, VERB_LAST, ways } from "./understand.ts";

export type Filter = {
  rule?: Rule;
  map?: string;
  weapon?: string;
  mode?: ModeKey;
  when?: When;
  /** The last n matches; after n losses in a row. */
  n?: number;
  after?: number;
  /** A weapon on the other side; in the player's team. */
  foe?: string;
  ally?: string;
};
export type Frame =
  | { kind: "stat"; metric: Metric; agg: Agg | null; /** "How many", not a rate. */ count: boolean; /** "My stats": the averages too. */ sum?: boolean; /** "How many matches with ten splats": that many, or more. */ least?: number }
  | { kind: "rank"; by: By; order: Order; metric: Metric; /** "Mes trois pires maps". */ top?: number };
export type Reading = {
  frame: Frame | null;
  f: Filter;
  /** "En Zones ou en Tour": the second value of the filter that has two. */
  or: Filter | null;
  /** 0 to 1: how much of the sentence is explained by the frame and its filters. */
  score: number;
  /** The words of the sentence, and those left without the filters: "mon record en tour" is "mon record". */
  units: string[];
  bare: string[];
  spans: Span[];
};
type Piece = { v: string; s: Span };

const NAMED = [...Array(7).keys()].map((i) => `wd${i}`).concat([...Array(12).keys()].map((i) => `mo${i}`));
/** What a word that says little weighs ("c'est quoi"); the others weigh 1. */
const SMALL = 0.05;

export class Reader {
  private small: Set<string>;
  /** "Open" is a mode, and a verb where it begins an order. */
  private opens: Set<string>;
  constructor(private tagger: Tagger, l: Speech) {
    this.opens = new Set(list(l.words?.["go.open"] ?? "").flatMap(ways).map((w) => units(w, tagger.same).join(" ")));
    this.small = new Set(units(l.small ?? "", tagger.same).concat((l.small ?? "").split(" ")));
  }
  weight = (u: string) => (this.small.has(u) ? SMALL : 1);

  read(text: string): Reading {
    const { units, spans } = this.tagger.read(text, false), used = new Set<Span>();
    const all = (kind: string): Piece[] => spans.flatMap((s) => s.is.filter(([k]) => k === kind).map(([, v]) => ({ v, s })));
    const take = (...l: (Piece | undefined)[]) => l.forEach((x) => x && used.add(x.s));
    const f: Filter = {}, or: Filter = {}, team = all("r.team")[0], beats = all("r.beats")[0], cross = all("r.cross")[0], against = [...all("r.against"), ...all("v.beat")];
    /** The first value of a kind is the filter; another one, what it is compared with. */
    const filter = <K extends "rule" | "map" | "weapon" | "mode" | "when" | "foe" | "ally" | "n">(k: K, x: Piece, v: Filter[K]) => {
      if (f[k] === undefined) f[k] = v;
      else if (f[k] !== v && or[k] === undefined) or[k] = v;
      take(x);
    };
    for (const x of all("rule")) if (x.v !== "turf") filter("rule", x, x.v as Rule);
    for (const x of all("map")) filter("map", x, x.v);
    // "Un rouleau" is any roller, even where a weapon has that very name.
    for (const x of all("weapon").filter((x, _, l) => x.v.startsWith("class:") || !l.some((y) => y.s === x.s && y.v.startsWith("class:")))) {
      // "Contre un rouleau", but "ローラー相手に".
      const no = against.find((a) => (a.s.to <= x.s.from && x.s.from - a.s.to <= 2) || (VERB_LAST.test(text) && a.s.from >= x.s.to && a.s.from - x.s.to <= 1));
      filter(no || cross || beats ? "foe" : team ? "ally" : "weapon", x, x.v);
      take(no, no ? undefined : cross ?? beats ?? team);
    }
    for (const x of all("mode")) {
      const verb = x.s.from === 0 && x.s.to < units.length && this.opens.has(units.slice(0, x.s.to).join(" "));
      if (!verb && !all("rule").some((r) => r.s === x.s && r.v !== "turf")) filter("mode", x, x.v as ModeKey);
    }
    for (const k of ["day", "yesterday", "week", "lastweek", "month", "lastmonth", "season", "lastseason", "session", "lastsession", "year", "ever", "weekend", "morning", "afternoon", "evening", "night", ...NAMED] as When[]) {
      for (const x of all(`w.${k}`)) filter("when", x, k);
    }
    for (const x of all("last.n")) filter("n", x, Number(x.v));
    for (const x of all("after.n").slice(0, 1)) f.after = Number(x.v), take(x);
    // "On the map Manta Maria", "в режиме Башня": the word says what the name after it is, nothing else.
    const told = [["b.map", "map"], ["b.weapon", "weapon"], ["b.rule", "rule"], ["b.rule", "mode"]].flatMap(([b, k]) => all(b).filter((x) => all(k).some((y) => y.s.from >= x.s.to && y.s.from - x.s.to <= 1)));
    take(...told);
    // "avec le", "au", "en face": the small words around a filter.
    for (const x of all("r.with")) if (spans.some((s) => used.has(s) && s.from >= x.s.to && s.from - x.s.to <= 1)) take(x);
    const filters = [...used], bare = units.filter((_, i) => !filters.some((s) => i >= s.from && i < s.to));

    const frame = this.frame((k) => all(k).filter((x) => !told.some((t) => t.s === x.s && k.startsWith("b."))), take, f, { team, beats, cross, against: against[0], packed: NO_SPACES.test(text) }, Object.keys(or).length > 0);
    let got = 0, sum = 0;
    units.forEach((u, i) => {
      const w = this.weight(u);
      sum += w;
      if ([...used].some((s) => i >= s.from && i < s.to)) got += w;
    });
    return { frame, f, or: Object.keys(or).length ? { ...f, ...or } : null, score: sum ? got / sum : 0, units, bare, spans };
  }

  private frame(all: (kind: string) => Piece[], take: (...l: (Piece | undefined)[]) => void, f: Filter, r: Record<"team" | "beats" | "cross" | "against", Piece | undefined> & { packed: boolean }, twice: boolean): Frame | null {
    const long = all("x.long")[0], short = all("x.short")[0], compare = all("v.compare")[0], filtered = Object.keys(f).length > 0;
    const m = (k: Metric | "sum") => all(`m.${k}`)[0], of = <T extends string>(kind: string, l: T[]) => l.flatMap((v) => all(`${kind}.${v}`).map((x) => ({ v, s: x.s }))).sort((a, b) => a.s.from - b.s.from);
    const orders = of<Order>("o", ["best", "worst", "most", "least"]), aggs = of<Agg>("a", ["avg", "min", "total", "max", "low", "last", "prev"]);
    const by = of<By>("b", ["foe", "map", "weapon", "rule", "hour", "day", "mate", "player", "build"]), counted = of<Metric>("m", ["koloss", "ka", "kd", "kill", "assist", "death", "special", "paint", "ko", "duration", "medal", "wr", "xp"]);
    const win = m("win"), loss = m("loss"), game = m("game"), play = all("v.play")[0], many = all("q.count")[0], sum = m("sum"), streak = all("m.streak")[0], time = m("time");

    const order = orders.find((x) => x.v === "best" || x.v === "worst") ?? orders[0], g = by[0];
    // "Avec qui je perds ?" needs no "the most".
    if (g && (order || r.beats || (g.v === "mate" && (win || loss)) || (play && !many && g.v !== "hour"))) {
      let group = g.v, o: Order = order?.v ?? (r.beats ? "worst" : "most"), metric: Metric = "wr";
      if (group === "weapon" && (r.beats || r.cross || r.against)) group = "foe", take(r.beats, r.cross, r.against);
      else if (group === "weapon" && r.team) group = "ally", take(r.team);
      else if (group === "player") take(r.cross, r.against);
      const what = counted.find((x) => x.s !== g.s && x.v !== "wr");
      if (what) metric = what.v, take(what);
      else if (win || loss) o = !!win === (o === "most" || o === "best") ? "best" : "worst", take(win, loss);
      // "The weapon that beats me the most" is the worst to meet.
      else if (r.beats) o = o === "best" || o === "least" ? "best" : "worst";
      else if (o === "most" || o === "least") metric = "game";
      const top = all("n").find((x) => Number(x.v) >= 2 && Number(x.v) <= 5);
      take(g, play, many, top, ...orders, metric === "game" ? game : undefined, ...(group === "mate" || group === "weapon" || group === "build" ? all("r.with") : []));
      return { kind: "rank", by: group, order: o, metric, ...(top ? { top: Number(top.v) } : {}) };
    }
    // "Qui a fait le plus de kills au dernier match ?" is about the others.
    if (all("q.who")[0] && !g && (r.team || aggs.some((x) => x.v === "last"))) return null;
    // "Qui me fait perdre ?": a teammate.
    if (all("q.who")[0] && !g && loss && !r.team && !aggs.length) return take(all("q.who")[0], loss, play, ...orders), { kind: "rank", by: "mate", order: "worst", metric: "wr" };
    // "Qui me bat le plus ?": a player.
    if (all("q.who")[0] && !g && r.beats) return take(all("q.who")[0], r.beats, ...orders, play), { kind: "rank", by: "player", order: "worst", metric: "wr" };
    const agg = aggs.find((x) => x.v !== "total") ?? aggs[0], one = (metric: Metric, ...l: (Piece | undefined)[]): Frame => {
      take(...l, ...aggs, many, play, win, loss, sum);
      return { kind: "stat", metric, agg: agg?.v ?? null, count: !!many };
    };
    const agg0 = (v: Agg): Frame => (take(time, game, play), { kind: "stat", metric: "duration", agg: v, count: false });
    if (streak && (win || loss)) return one(loss ? "lossrun" : "winrun", streak);
    if (long || short) return take(long, short), agg0(long ? "max" : "low");
    // Rank points are not XP.
    const what = counted.find((x) => x.v !== "xp" || !f.mode?.startsWith("anarchy"));
    // Not "on average"; and where the words are not apart, "이" is a two or the end of a word: only with "at least".
    const least = many && !agg && what && ["kill", "assist", "ka", "death", "special"].includes(what.v) && (!r.packed || all("q.least")[0] || all("q.over")[0]) ? all("n").find((x) => Number(x.v) > 1) : undefined;
    if (least) return take(least, all("q.least")[0], all("q.over")[0]), { ...one(what!.v, what, game, time), count: true, least: Number(least.v) + Number(!!all("q.over")[0]) } as Frame;
    if (what?.v === "ko") return one(loss ? "koloss" : "ko", what, game);
    if (what) return one(what.v, what, time, game);
    // "How long have I played" is a piece of its own.
    if (time && (play || f.when || many || time.s.to - time.s.from >= 3) && !game && !win && !loss) return one("time", time);
    // "My record of wins": in a row.
    if ((win || loss) && agg?.v === "max" && !many) return one(win ? "winrun" : "lossrun", game);
    if (win || loss) return one(many ? (win ? "win" : "loss") : "wr", game);
    if (sum) return { ...one("wr", game), sum: true } as Frame;
    if (many && (game || play || f.mode)) return one("game", game);
    // "Est-ce que je joue mieux le soir ou le matin ?"
    if ((twice || filtered) && (orders.length || play || game || compare || r.beats)) return take(...orders, compare), one("wr", game);
    // "My average in Tower Control": of what is not said, so how it goes there.
    if (aggs[0]?.v === "avg" && filtered) return one("wr");
    // "Le liquidateur ou le calibre deux mille ?"
    if (twice) return one("wr", game);
    // "Mes dix derniers matchs", "ma saison", "en zones": what they add up to.
    return null;
  }
}
