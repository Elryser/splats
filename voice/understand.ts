// What was said to SPLATS, understood (1.9.1). Vosk only knows the sentences of lang/<language>.json (and any mix of their
// words); here, what it heard is compared with each of them, and the closest one says what is wanted. Pure.
//   In lang/*.json: "a / b" two sentences, "(x)" may be left out, "(x|y)" one of them, {rule} {map} {weapon} {page} {n} a value.
import type { Rule } from "splats/types.ts";
import han from "./lang/han.json" with { type: "json" };

export type Slots = {
  rule?: Rule;
  map?: string;
  weapon?: string;
  page?: string;
  n?: number;
  /** 1.9.2: a bonus of the gear, a word to explain; a time to come (part of the day, tomorrow, in n hours). */
  ability?: string;
  term?: string;
  /** The rank of an achievement: bronze, silver, gold, diamond. */
  tier?: string;
  part?: string;
  day?: string;
  in?: number;
};
export type Said = { ask: string; slots: Slots; text: string };
export type Speech = {
  /** Its two names, as Vosk writes what it hears of them; then as the page writes them. */
  names: Record<string, string>;
  called: Record<string, string>;
  calls: string;
  /** Words that say nothing: "euh", "s'il te plaît". */
  fill: string;
  rules: Partial<Record<Rule, string>>;
  pages: Record<string, string>;
  numbers: Record<string, string>;
  /** The figures of the weapons' names, as they are said. */
  figures?: Record<string, string>;
  ask: Record<string, string>;
  /** What SPLATS answers; the ways of saying it are separated by " // ". */
  say: Record<string, string>;
  /** The questions as the page writes them, when Vosk writes them otherwise (traditional Chinese). */
  shown?: Record<string, string>;
  /** 1.9.2: the pieces of a free question (words.ts), and what sounds the same: words written in several ways, the last letters
      that are not heard ("la prochaine map", "les prochaines maps"). */
  words?: Record<string, string>;
  modes?: Record<string, string>;
  same?: [string, string][];
  /** Words of a map's or a weapon's name that are ordinary words too. */
  notnames?: string;
  /** What only opens a question ("c'est quoi", "est-ce que"). */
  leads?: string;
  /** The words that say little ("c'est", "mon", "de"). */
  small?: string;
  /** The figures of an XP goal, by fifties. */
  big?: Record<string, string>;
  /** The kinds of weapons ("un chargeur"), more ways than the page's own word. */
  classes?: Record<string, string>;
  /** What can be turned on and off, SPLATS's backgrounds and its languages, as they are said. */
  settings?: Record<string, string>;
  themes?: Record<string, string>;
  langs?: Record<string, string>;
  /** The short forms of the pages ("m." for matches), and what they stand for: aloud.ts. */
  aloud?: [string, string][];
  /** The titles of the pages said another way: the title as the page writes it, then those ways. */
  topics?: Record<string, string>;
  /** What links a question to the one before ("et mes morts ?"). */
  links?: string;
  /** What can be clicked after an answer in writing: yes, no, more, why, tip. */
  offer?: Record<string, string>;
  /** "The first one", "the second one"... of a list it has just given. */
  ordinals?: Record<string, string>;
  /** What is typed, as it would be said: "2000" → "deux mille", "xp" → "x p". */
  typed?: [string, string][];
  /** What can be asked, by theme, for the settings page: written as they are read. */
  examples?: Record<string, string>;
  /** The words SPLATS explains ("def.…" in `say`). */
  terms?: Record<string, string>;
  /** Turns of phrase that teach Vosk which word follows which: phrases.ts. */
  turns?: string[];
  /** What goes in their {slots}, besides the names and the pieces. */
  lists?: Record<string, string>;
  /** The words of the game that Vosk does not know, and what it writes instead ("seauceur": "soccer"), as measured. */
  sounds?: Record<string, string>;
  /** What players call a map or a weapon, by its name in the game ("マテガイ放水路": "マテガイ"). */
  nick?: Record<string, string>;
  /** Traditional Chinese: its lists are in the simplified characters that Vosk writes. */
  simplified?: boolean;
};
export type Named = { id: string; name: string };
/** Japanese and Chinese are written without spaces, and Vosk cuts Korean words in pieces: compared letter by letter. */
export const NO_SPACES = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
/** Japanese and Korean: the verb ends the sentence, and the small words come after what they are about. */
export const VERB_LAST = /[\u3040-\u30ff\uac00-\ud7af]/;
/** The simplified character of each traditional one, so that both ways of writing Chinese are one here. */
const PAIRS = [...han.pairs], SIMPLE = new Map(PAIRS.flatMap((c, i) => (i % 2 ? [] : [[c, PAIRS[i + 1]] as const])));
export const simple = (s: string): string => [...s].map((c) => SIMPLE.get(c) ?? c).join("");

export const list = (s: string) => s.split(" / ").map((x) => x.trim()).filter(Boolean);
/** Every sentence of "a (b) (c|d)". */
export function ways(s: string): string[] {
  const m = s.match(/\(([^()]*)\)/);
  if (!m) return [s.replace(/\s+/g, " ").trim()];
  const parts = m[1].split("|"), at = m.index!;
  return (parts.length > 1 ? parts : ["", m[1]]).flatMap((p) => ways(s.slice(0, at) + p + s.slice(at + m[0].length)));
}
/** A name as it is said: no figures, no signs. */
export const spoken = (s: string) => s.toLowerCase().normalize("NFC").replace(/[’`]/g, "'").replace(/[^\p{L}\p{M}' ー-]+/gu, " ").replace(/\s+/g, " ").trim();

/** A weapon and its other kits: "Sabrifrice menthe" and "Sabrifrice charbon" are both a "sabrifrice". */
const family = (id: string): string => {
  try {
    const n = /^Weapon-(\d+)$/.exec(atob(id))?.[1];
    return n ? `w${Math.floor(Number(n) / 10)}` : id;
  } catch {
    return id;
  }
};
/** The ways of naming each one: its whole name, each of its words that no other one has, and what players call it.
    `figures`: how they are said ("Calibre 2000" is "calibre deux mille"). */
export function shortNames(all: Named[], common: Set<string> = new Set(), { figures = {}, numbers = {}, sounds = {}, nick = {} }: Partial<Pick<Speech, "figures" | "numbers" | "sounds" | "nick">> = {}): Map<string, string[]> {
  // A word that only one family has is the name of its first weapon, unless a single one of them has it.
  const seen = new Map<string, string[]>(), once = (w: string, id: string) => {
    const l = seen.get(w)!;
    return l.length === 1 || (l[0] === id && l.every((x) => family(x) === family(id)));
  };
  const each = all.map((x) => {
    const plain = spoken(x.name), said = [...x.name.matchAll(/\d+/g)].filter((m) => Number(m[0]) >= 40 && m[0] !== "100").map((m) => figures[m[0]]).filter(Boolean); // "five" and "a hundred" name nothing
    const full = /\d/.test(x.name) ? spoken(x.name.replace(/\d+/g, (n) => ` ${figures[n] ?? list(numbers[n] ?? "")[0] ?? ""} `)) : plain;
    for (const w of new Set([plain, ...plain.split(" "), ...said])) seen.set(w, [...(seen.get(w) ?? []), x.id]);
    return { id: x.id, plain, full, said, called: nick[x.name] ? list(nick[x.name]) : [] };
  });
  return new Map(each.map(({ id, plain, full, said, called }) => {
    // Two letters are a word in Korean or in Chinese.
    const own = plain.split(" ").filter((w) => w.length >= (NO_SPACES.test(w) ? 2 : 4) && once(w, id) && !common.has(w));
    const names = [full, ...(full === plain || once(plain, id) ? [plain] : []), ...own, ...said.filter((x) => once(x, id)), ...called].filter(Boolean);
    return [id, [...new Set(names.flatMap((n) => [n, ...heardAs(n, sounds)]))]];
  }));
}
/** A name as Vosk writes it, when it has words that Vosk does not know: with each of the sounds of one, the first of the others. */
function heardAs(name: string, sounds: Record<string, string>): string[] {
  const cut = name.replaceAll("-", " ").replace(/'(?=\S)/g, "' ").split(" "), unknown = cut.filter((w) => sounds[w]);
  if (!unknown.length) return [];
  const most = Math.max(...unknown.map((w) => list(sounds[w]).length));
  return Array.from({ length: most }, (_, i) => cut.map((w) => (sounds[w] ? list(sounds[w])[i] ?? list(sounds[w])[0] : w)).join(" ").replace(/' /g, "'"));
}

/** Every sentence SPLATS understands, with what it means. */
export function sentences(l: Speech, maps: Named[], weapons: Named[], abilities: Named[] = [], tiers: Named[] = []): Said[] {
  const common = new Set(Object.values(l.ask).join(" ").split(/[^\p{L}\p{M}'-]+/u));
  const mapNames = shortNames(maps, common, { sounds: l.sounds, nick: l.nick }), weaponNames = shortNames(weapons, common, l), out: Said[] = [];
  const values: Record<string, [Slots, string][]> = {
    rule: Object.entries(l.rules).flatMap(([rule, s]) => list(s!).map((x): [Slots, string] => [{ rule: rule as Rule }, x])),
    map: maps.flatMap((m) => mapNames.get(m.id)!.map((x): [Slots, string] => [{ map: m.id }, x])),
    weapon: weapons.flatMap((w) => weaponNames.get(w.id)!.map((x): [Slots, string] => [{ weapon: w.id }, x])),
    page: Object.entries(l.pages).flatMap(([page, s]) => list(s).map((x): [Slots, string] => [{ page }, x])),
    n: Object.entries(l.numbers).flatMap(([n, s]) => list(s).map((x): [Slots, string] => [{ n: Number(n) }, x])),
    ability: abilities.map((a): [Slots, string] => [{ ability: a.id }, spoken(a.name)]).filter(([, x]) => x),
    tier: tiers.map((x): [Slots, string] => [{ tier: x.id }, spoken(x.name)]),
    term: Object.entries(l.terms ?? {}).flatMap(([term, s]) => list(s).map((x): [Slots, string] => [{ term }, x])),
  };
  const put = (ask: string, text: string, slots: Slots) => {
    const m = text.match(/\{(\w+)\}/);
    if (!m) return void out.push({ ask, slots, text });
    for (const [slot, word] of values[m[1]] ?? []) put(ask, text.replace(m[0], word), { ...slots, ...slot });
  };
  for (const [ask, s] of Object.entries(l.ask)) for (const x of list(s).flatMap(ways)) put(ask, x, {});
  return out;
}

/** The ways its name comes out: "ce plat", "hé ce plat"... */
export const wakeWords = (l: Speech, name: string) => list(l.calls).flatMap((c) => list(l.names[name] ?? l.names.splats).flatMap((n) => ways(c.replace("{name}", n))));

/** The words of a text as they are compared; one letter at a time when the language is written without spaces. */
export function units(text: string, same: [RegExp, string][]): string[] {
  if (NO_SPACES.test(text)) return [...simple(text.toLowerCase().replaceAll(" ", ""))];
  // "l'arme" may come as one word or two, "avant-dernier" with or without its dash.
  return text.toLowerCase().replaceAll("-", " ").replace(/['’]/g, "' ").split(" ").filter(Boolean).map((w) => {
    let s = w.normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC");
    for (const [re, to] of same) s = s.replace(re, to);
    return s || w;
  });
}
/** The words of a text as they are written, one for each of its units; and the part of it between two of them. */
export const pieces = (text: string): string[] => (NO_SPACES.test(text) ? [...text.replaceAll(" ", "")] : text.replaceAll("-", " ").replace(/['’]/g, "' ").split(" ").filter(Boolean));
export function between(text: string, from: number, to = Infinity): string {
  if (!NO_SPACES.test(text)) return pieces(text).slice(from, to).join(" ").replace(/' /g, "'").trim();
  let i = 0, out = "";
  for (const c of text) {
    if (c !== " ") i++;
    if (i > from && i <= to) out += c;
  }
  return out.trim();
}
export const sameOf = (l: Speech): [RegExp, string][] => (l.same ?? []).map(([re, to]) => [new RegExp(re, "u"), to]);

type Bag = Map<string, number>;
const bagOf = (words: string[]): Bag => {
  const b: Bag = new Map();
  for (const w of words) b.set(w, (b.get(w) ?? 0) + 1);
  return b;
};
/** The words of a text as they are compared; its letters two by two when it is written without spaces. */
export function cut(text: string, same: [RegExp, string][] = []): string[] {
  if (!NO_SPACES.test(text)) return units(text, same);
  const s = simple(text.toLowerCase().replaceAll(" ", ""));
  return s.length < 2 ? [s] : Array.from({ length: s.length - 1 }, (_, i) => s.slice(i, i + 2));
}

export class Understanding {
  private weight = new Map<string, number>();
  /** A word that is in none of them says as much as one that is in a single one. */
  private rare = 1;
  /** `own`: its words without its number: "52" alone is not "52 minutes". */
  private known: { said: Said; words: string[]; bag: Bag; total: number; own?: string[] }[];
  private fillers: string[];
  private same: [RegExp, string][];
  constructor(l: Speech, private said: Said[]) {
    this.same = sameOf(l);
    this.fillers = [...list(l.fill), "[unk]"].sort((a, b) => b.length - a.length);
    const asks = new Map<string, Set<string>>();
    for (const x of said) for (const w of cut(x.text, this.same)) (asks.get(w) ?? asks.set(w, new Set()).get(w)!).add(x.ask);
    const n = new Set(said.map((x) => x.ask)).size;
    // "quoi" is in many sentences and says little; "palourdes" says a lot.
    for (const [w, s] of asks) this.weight.set(w, Math.log(1 + n / s.size));
    this.rare = Math.log(1 + n);
    const figures = new Set(Object.values(l.numbers).flatMap(list).flatMap((x) => cut(x, this.same)));
    this.known = said.map((x) => {
      const words = cut(x.text, this.same), bag = bagOf(words);
      return { said: x, words, bag, total: this.sum(bag), own: x.slots.n === undefined ? undefined : words.filter((w) => !figures.has(w)) };
    });
  }
  private sum(b: Bag) {
    let s = 0;
    for (const [w, n] of b) s += n * (this.weight.get(w) ?? this.rare);
    return s;
  }
  /** Whether most of what counts in one is not in the other. */
  private misses(a: Bag, b: Bag): boolean {
    let all = 0, miss = 0;
    for (const [w, n] of a) {
      const x = this.weight.get(w) ?? this.rare;
      if (x < this.rare * 0.6) continue;
      all += n * x;
      if (!b.has(w)) miss += n * x;
    }
    return all > 0 && miss > all * 0.5;
  }
  /** The closest sentence, and how close (0 to 1); null: nothing like it. With "well" and the like, then without. `skip`: all
      but this question. */
  find(text: string, skip?: string): { said: Said; score: number } | null {
    let bare = ` ${text} `;
    for (const f of this.fillers) bare = bare.replaceAll(` ${f} `, " ");
    const a = this.closest(text, skip), b = bare.trim() === text ? null : this.closest(bare.trim(), skip);
    return a && b ? (b.score > a.score ? b : a) : a ?? b;
  }
  private closest(s: string, skip?: string): { said: Said; score: number } | null {
    if (!s) return null;
    const words = cut(s, this.same), bag = bagOf(words), total = this.sum(bag), pairs = new Set(words.slice(1).map((w, i) => `${words[i]} ${w}`));
    let best: { said: Said; score: number } | null = null;
    for (const k of this.known) {
      if (k.said.ask === skip || (k.own?.length && !k.own.some((w) => bag.has(w)))) continue;
      let same = 0;
      for (const [w, n] of k.bag) same += Math.min(n, bag.get(w) ?? 0) * this.weight.get(w)!;
      if (!same) continue;
      let score = 2 * same / (total + k.total);
      // The same words in another order are a little less close.
      const inOrder = k.words.slice(1).filter((w, i) => pairs.has(`${k.words[i]} ${w}`)).length, most = Math.max(1, k.words.length - 1, words.length - 1);
      score = score * 0.9 + 0.1 * (words.length < 2 && k.words.length < 2 ? 1 : inOrder / most);
      // "C'est quoi la météo ?" has the words of "c'est quoi la méta ?", all but the one that counts.
      if (score > (best?.score ?? 0) && score < 0.9 && this.misses(bag, k.bag)) score *= 0.75;
      if (!best || score > best.score + 1e-9) best = { said: k.said, score };
    }
    return best;
  }
}

export type HeardWord = { word: string; conf: number };
