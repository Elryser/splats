// What was said to SPLATS, understood (1.9.1). Vosk only knows the sentences of lang/<language>.json (and any mix of their
// words); here, what it heard is compared with each of them, and the closest one says what is wanted. Pure.
//   In lang/*.json: "a / b" two sentences, "(x)" may be left out, "(x|y)" one of them, {rule} {map} {weapon} {page} {n} a value.
import type { Rule } from "../types.ts";

export type Slots = { rule?: Rule; map?: string; weapon?: string; page?: string; n?: number };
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
  /** The last letters that are not heard (French): "la prochaine map" and "les prochaines maps", "tu sers" and "il sert". */
  silent?: string;
  /** The questions as the page writes them, when Vosk writes them otherwise (traditional Chinese). */
  shown?: Record<string, string>;
};
export type Named = { id: string; name: string };
/** Japanese and Chinese are written without spaces, and Vosk cuts Korean words in pieces: compared letter by letter. */
const NO_SPACES = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;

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

/** The ways of naming each one: its whole name, and each of its words that no other one has. `figures`: how they are said
    ("Calibre 2000" is "calibre deux mille"). */
export function shortNames(all: Named[], common: Set<string> = new Set(), figures: Record<string, string> = {}): Map<string, string[]> {
  const seen = new Map<string, number>(), once = (w: string) => seen.get(w) === 1;
  const each = all.map((x) => {
    const plain = spoken(x.name), said = [...x.name.matchAll(/\d+/g)].map((m) => figures[m[0]]).filter(Boolean);
    const full = said.length ? spoken(x.name.replace(/\d+/g, (n) => ` ${figures[n] ?? ""} `)) : plain;
    for (const w of new Set([plain, ...plain.split(" "), ...said])) seen.set(w, (seen.get(w) ?? 0) + 1);
    return { id: x.id, plain, full, said };
  });
  return new Map(each.map(({ id, plain, full, said }) => {
    const own = plain.split(" ").filter((w) => w.length >= 4 && once(w) && !common.has(w));
    return [id, [...new Set([full, ...(full === plain || once(plain) ? [plain] : []), ...own, ...said.filter(once)])].filter(Boolean)];
  }));
}

/** Every sentence SPLATS understands, with what it means. */
export function sentences(l: Speech, maps: Named[], weapons: Named[]): Said[] {
  const common = new Set(Object.values(l.ask).join(" ").split(/[^\p{L}\p{M}'-]+/u));
  const mapNames = shortNames(maps, common), weaponNames = shortNames(weapons, common, l.figures), out: Said[] = [];
  const values: Record<string, [Slots, string][]> = {
    rule: Object.entries(l.rules).flatMap(([rule, s]) => list(s!).map((x): [Slots, string] => [{ rule: rule as Rule }, x])),
    map: maps.flatMap((m) => mapNames.get(m.id)!.map((x): [Slots, string] => [{ map: m.id }, x])),
    weapon: weapons.flatMap((w) => weaponNames.get(w.id)!.map((x): [Slots, string] => [{ weapon: w.id }, x])),
    page: Object.entries(l.pages).flatMap(([page, s]) => list(s).map((x): [Slots, string] => [{ page }, x])),
    n: Object.entries(l.numbers).flatMap(([n, s]) => list(s).map((x): [Slots, string] => [{ n: Number(n) }, x])),
  };
  const put = (ask: string, text: string, slots: Slots) => {
    const m = text.match(/\{(\w+)\}/);
    if (!m) return void out.push({ ask, slots, text });
    for (const [slot, word] of values[m[1]] ?? []) put(ask, text.replace(m[0], word), { ...slots, ...slot });
  };
  for (const [ask, s] of Object.entries(l.ask)) for (const x of list(s).flatMap(ways)) put(ask, x, {});
  return out;
}

/**
 * What Vosk is given: each sentence alone (an answer to a question), and after SPLATS's name. It only learns which word
 * follows which: of the many sentences that differ by a map or by its name, those that bring a new pair are enough.
 */
export function phrases(l: Speech, name: string, said: Said[]): string[] {
  const names = wakeWords(l, name), out = new Set<string>([...names, ...list(l.fill), "[unk]"]), pairs = new Set<string>();
  const put = (text: string, always: boolean) => {
    const w = ["<", ...text.split(" "), ">"], fresh = w.slice(1).map((x, i) => `${w[i]} ${x}`).filter((p) => !pairs.has(p));
    if (!always && !fresh.length) return;
    out.add(text);
    for (const p of fresh) pairs.add(p);
  };
  for (const x of said) if (!Object.keys(x.slots).length) put(x.text, true);
  for (const x of said) put(x.text, false);
  for (const n of names) for (const x of said) put(`${n} ${x.text}`, false);
  return [...out];
}
/** The ways its name comes out: "ce plat", "hé ce plat"... */
export const wakeWords = (l: Speech, name: string) => list(l.calls).flatMap((c) => list(l.names[name] ?? l.names.splats).flatMap((n) => ways(c.replace("{name}", n))));

type Bag = Map<string, number>;
const bagOf = (words: string[]): Bag => {
  const b: Bag = new Map();
  for (const w of words) b.set(w, (b.get(w) ?? 0) + 1);
  return b;
};
/** The words of a text; its letters two by two when it is written without spaces. `silent`: the endings that are not heard. */
export function cut(text: string, silent: RegExp | null = null): string[] {
  if (!NO_SPACES.test(text)) return text.split(" ").filter(Boolean).map((w) => (silent && w.length > 3 ? w.replace(silent, "") : w));
  const s = text.replaceAll(" ", "");
  return s.length < 2 ? [s] : Array.from({ length: s.length - 1 }, (_, i) => s.slice(i, i + 2));
}

export class Understanding {
  private weight = new Map<string, number>();
  /** A word that is in none of them says as much as one that is in a single one. */
  private rare = 1;
  private known: { said: Said; words: string[]; bag: Bag; total: number }[];
  private fillers: string[];
  private silent: RegExp | null;
  constructor(l: Speech, private said: Said[]) {
    this.silent = l.silent ? new RegExp(l.silent) : null;
    this.fillers = [...list(l.fill), "[unk]"].sort((a, b) => b.length - a.length);
    const asks = new Map<string, Set<string>>();
    for (const x of said) for (const w of cut(x.text, this.silent)) (asks.get(w) ?? asks.set(w, new Set()).get(w)!).add(x.ask);
    const n = new Set(said.map((x) => x.ask)).size;
    // "quoi" is in many sentences and says little; "palourdes" says a lot.
    for (const [w, s] of asks) this.weight.set(w, Math.log(1 + n / s.size));
    this.rare = Math.log(1 + n);
    this.known = said.map((x) => {
      const words = cut(x.text, this.silent), bag = bagOf(words);
      return { said: x, words, bag, total: this.sum(bag) };
    });
  }
  private sum(b: Bag) {
    let s = 0;
    for (const [w, n] of b) s += n * (this.weight.get(w) ?? this.rare);
    return s;
  }
  /** The closest sentence, and how close (0 to 1); null: nothing like it. With "well" and the like, then without. */
  find(text: string): { said: Said; score: number } | null {
    let bare = ` ${text} `;
    for (const f of this.fillers) bare = bare.replaceAll(` ${f} `, " ");
    const a = this.closest(text), b = bare.trim() === text ? null : this.closest(bare.trim());
    return a && b ? (b.score > a.score ? b : a) : a ?? b;
  }
  private closest(s: string): { said: Said; score: number } | null {
    if (!s) return null;
    const words = cut(s, this.silent), bag = bagOf(words), total = this.sum(bag), pairs = new Set(words.slice(1).map((w, i) => `${words[i]} ${w}`));
    let best: { said: Said; score: number } | null = null;
    for (const k of this.known) {
      let same = 0;
      for (const [w, n] of k.bag) same += Math.min(n, bag.get(w) ?? 0) * this.weight.get(w)!;
      if (!same) continue;
      let score = 2 * same / (total + k.total);
      // The same words in another order are a little less close.
      const inOrder = k.words.slice(1).filter((w, i) => pairs.has(`${k.words[i]} ${w}`)).length, most = Math.max(1, k.words.length - 1, words.length - 1);
      score = score * 0.9 + 0.1 * (words.length < 2 && k.words.length < 2 ? 1 : inOrder / most);
      if (!best || score > best.score + 1e-9) best = { said: k.said, score };
    }
    return best;
  }
}

export type HeardWord = { word: string; conf: number };
/** `missed`: SPLATS was surely called, and what follows is like nothing it knows. */
export type Understood = { said: Said | null; missed: boolean; score: number; nameConf: number | null; conf: number; rest: string };
/** Words that may come before its name ("bon, euh, Splats...") without making it a conversation about something else. */
const BEFORE = 2;
/**
 * What was heard, without SPLATS's name: what comes after it ("Splats, la suite ?"), else what comes before ("la suite, Splats ?").
 * Ordinary talk ends up as a string of words from the list, its name among them now and then: a name in the middle of
 * other words only counts when what follows is, word for word, one of the sentences.
 */
export function understand(u: Understanding, names: string[], heard: { text: string; words: HeardWord[] }): Understood {
  const words = heard.words.length ? heard.words : heard.text.split(" ").filter(Boolean).map((word) => ({ word, conf: 1 })), mean = (l: HeardWord[]) => (l.length ? l.reduce((a, x) => a + x.conf, 0) / l.length : 0);
  const at: { from: number; to: number }[] = [], alike = [...names].sort((a, b) => b.length - a.length).map((x) => x.replaceAll(" ", ""));
  for (let i = 0; i < words.length; i++) {
    for (let j = Math.min(words.length, i + 6); j > i; j--) {
      if (!alike.includes(words.slice(i, j).map((w) => w.word).join(""))) continue;
      at.push({ from: i, to: j });
      i = j - 1;
      break;
    }
  }
  const real = (l: HeardWord[]) => l.filter((w) => w.word !== "[unk]"), before = real(words.slice(0, at[0]?.from ?? 0));
  // Its name may come back in the sentence ("Splats, when is Splat Zones?"): read from the first one, and from the last.
  const from = (name: { from: number; to: number } | undefined): Understood => {
    const after = real(name ? words.slice(name.to) : words), said = after.length ? after : before, early = !name || !after.length || real(words.slice(0, name.from)).length <= BEFORE;
    const rest = said.map((w) => w.word).join(" "), found = rest ? u.find(rest) : null, score = found?.score ?? 0, conf = mean(said), nameConf = name ? mean(words.slice(name.from, name.to)) : null;
    const ok = early ? score >= (after.length ? 0.7 : 0.85) && conf >= 0.55 && (nameConf ?? 1) >= (score >= 0.95 && conf >= 0.9 ? 0.2 : 0.35) : score >= 0.95 && said.length >= 3 && conf >= 0.85;
    return { said: ok ? found!.said : null, missed: !ok && early && !!after.length && after.length <= 6 && (nameConf ?? 0) >= 0.95 && conf >= 0.6, score, nameConf, conf, rest };
  };
  const last = from(at.at(-1)), first = at.length > 1 ? from(at[0]) : last;
  return (first.said && !last.said) || (!!first.said === !!last.said && first.score > last.score) ? first : last;
}
