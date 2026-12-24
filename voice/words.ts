// The words of a question (1.9.2): what each piece of a sentence stands for, in every language of the app. "combien de kills
// en moyenne en zones avec le calibre deux mille" is [kills] [average] [Splat Zones] [.52 Gal], whatever comes in between.
//   lang/*.json, "words": a piece → its ways of being said. m. what is counted (m.sum: a summary), a. how, o. which one,
//   b. by what, w. when, s. a moment of a match ("à trois contre quatre"), r. with or against, q.count "how many", v.play "I play", v.howto "how do I", v.beat the same against a weapon. last.n and after.n hold a number. The
//   rules, the modes, the maps, the weapons and the numbers have their own lists.
import type { AppLang } from "splats/lang.ts";
import { list, type Named, NO_SPACES, sameOf, shortNames, type Speech, units, ways } from "./understand.ts";
export { units } from "./understand.ts";

export type Metric = "wr" | "win" | "loss" | "game" | "kill" | "assist" | "ka" | "death" | "kd" | "special" | "paint" | "ko" | "koloss" | "time" | "duration" | "xp" | "medal" | "winrun" | "lossrun";
export type Agg = "avg" | "min" | "total" | "max" | "low" | "last" | "prev";
export type Order = "best" | "worst" | "most" | "least";
export type By = "map" | "weapon" | "rule" | "mode" | "hour" | "day" | "mate" | "player" | "foe" | "ally" | "build";
export type When = "day" | "yesterday" | "week" | "lastweek" | "month" | "lastmonth" | "season" | "lastseason" | "session" | "lastsession" | "year" | "ever" | "weekend" | "morning" | "afternoon" | "evening" | "night" | `wd${number}` | `mo${number}`;
export type ModeKey = "x" | "anarchy" | "anarchy_series" | "anarchy_open" | "turf" | "private" | "fest" | "challenge";
/** One piece of a sentence and what it may stand for (often one thing; "heures" is a length of play and a time of day). */
export type Span = { from: number; to: number; is: [kind: string, value: string][] };

const DRIVES = /^(page|setting|themeName|theme|lang|big|that|go\..*|all\..*)$/;
type Entry = { units: string[]; kind: string; value: string };
export class Tagger {
  private by = new Map<string, Entry[]>();
  readonly same: [RegExp, string][];
  /** Sentences are compared letter by letter in this language: so are the Latin names in them ("S-BLAST", "XP"). */
  private letters: boolean;
  constructor(l: Speech, maps: Named[], weapons: Named[], more: { kind: string; value: string; way: string }[] = [], lang?: AppLang) {
    this.same = sameOf(l);
    this.letters = NO_SPACES.test(l.ask.now);
    // The days and the months, as the language names them.
    for (let i = 0; lang && i < 12; i++) {
      if (i < 7) this.add(`w.wd${i}`, "", new Date(2026, 1, 1 + i).toLocaleDateString(lang, { weekday: "long" }));
      this.add(`w.mo${i}`, "", new Date(2026, i, 15).toLocaleDateString(lang, { month: "long" }));
    }
    const put = (kind: string, value: string, s: string) => {
      for (const w of list(s).flatMap(ways)) this.add(kind, value, w);
    };
    const numbers = Object.entries(l.numbers);
    for (const [k, s] of Object.entries(l.words ?? {})) {
      if (!s.includes("{n}")) put(k, "", s);
      else for (const [n, said] of numbers) for (const x of list(said)) put(k, n, s.replaceAll("{n}", x));
    }
    for (const [n, s] of numbers) put("n", n, s);
    for (const [r, s] of Object.entries(l.rules)) put("rule", r, s!);
    for (const [m, s] of Object.entries(l.modes ?? {})) put("mode", m, s);
    const common = new Set(Object.values(l.ask).join(" ").split(/[^\p{L}\p{M}'-]+/u));
    // "Marché Grefin" is not in "un build qui marche".
    const never = new Set(list(l.notnames ?? "").map((x) => units(x, this.same).join(" "))), names = (all: string[]) => all.filter((x) => !never.has(units(x, this.same).join(" ")));
    for (const [id, all] of shortNames(maps, common, l)) for (const x of names(all)) this.add("map", id, x);
    for (const [id, all] of shortNames(weapons, common, l)) for (const x of names(all)) this.add("weapon", id, x);
    for (const [c, s] of Object.entries(l.classes ?? {})) put("weapon", `class:${c}`, s);
    for (const x of more) this.add(x.kind, x.value, x.way);
  }
  /** Every word it knows, as it is written. */
  readonly ways = (): string[] => [...this.known];
  private known = new Set<string>();
  private add(kind: string, value: string, way: string) {
    this.known.add(way);
    const u = units(way, this.same);
    if (this.letters && !NO_SPACES.test(way) && way.length > 1) this.put(kind, value, [...way.toLowerCase().replace(/[\s'’-]+/g, "")]);
    this.put(kind, value, u);
  }
  private put(kind: string, value: string, u: string[]) {
    if (!u.length) return;
    const l = this.by.get(u[0]) ?? this.by.set(u[0], []).get(u[0])!;
    if (!l.some((e) => e.kind === kind && e.value === value && e.units.length === u.length && e.units.every((x, i) => x === u[i]))) l.push({ units: u, kind, value });
  }
  /**
   * The best way of cutting the sentence in known pieces: the longest ones, the fewest words left alone. `orders`: with the
   * pages, the settings and the verbs that drive SPLATS ("mon bilan" is a page, or a summary to be given).
   */
  read(text: string, orders = true): { units: string[]; spans: Span[] } {
    const u = units(text, this.same), n = u.length, best: { score: number; span: Span | null }[] = Array.from({ length: n + 1 }, () => ({ score: 0, span: null }));
    for (let i = n - 1; i >= 0; i--) {
      best[i] = { score: best[i + 1].score, span: null };
      const found = new Map<number, Span>();
      for (const e of this.by.get(u[i]) ?? []) {
        const to = i + e.units.length;
        if (to > n || (!orders && DRIVES.test(e.kind)) || !e.units.every((x, k) => x === u[i + k])) continue;
        const s = found.get(to) ?? found.set(to, { from: i, to, is: [] }).get(to)!;
        s.is.push([e.kind, e.value]);
      }
      for (const [to, span] of found) {
        const score = best[to].score + (to - i) ** 1.3;
        if (score > best[i].score) best[i] = { score, span };
      }
    }
    const spans: Span[] = [];
    for (let i = 0; i < n;) {
      const s = best[i].span;
      if (s) spans.push(s), i = s.to;
      else i++;
    }
    return { units: u, spans };
  }
}
