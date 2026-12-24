// What a page shows, said aloud (1.9.2): its lines become short sentences, its signs words ("+9,6", "24 m.", "mer. 23 déc."),
// and only what was asked is said first: the line with that name, the row of that map; the rest comes with "go on".
import type { AppLang } from "splats/lang.ts";
import type { Dict } from "splats/i18n_server.ts";
import type { Block } from "./pages.ts";
import { firstOf, NO_SPACE } from "./say.ts";

const NUM = /^[≈×~+−–-]?\s?\d[\d\s.,]*\s?(%|★|m\.|pts?\.?|XP|K|k|h|j|min|s)?$/u;
export const isFigure = (s: string) => NUM.test(s.trim()) || s === "—";
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Longer names for the short ones of a language: the days and the months, from the PC itself. Only beside a figure, or a day
 * on its own: "set" is September in Italian, and five matches; "so" is Sunday in German, and "so".
 */
function longNames(lang: AppLang): [RegExp, string][] {
  const out: [RegExp, string][] = [], add = (s: string, l: string, day = false) => {
    if (s === l) return;
    const w = `${escape(s)}${s.endsWith(".") ? "" : "\\.?"}`, year = lang.startsWith("en") ? "\\d" : "\\d{4}";
    out.push([new RegExp(day ? `(?<![\\p{L}\\p{N}])${w}(?=,? ?\\d|[\\s.,)]*$)` : `(?<=\\d\\.? ?(?:de )?)${w}(?![\\p{L}])|(?<![\\p{L}\\p{N}])${w}(?= ?${year})`, "giu"), l]);
  };
  for (let i = 0; i < 7; i++) {
    const d = new Date(2026, 1, 1 + i);
    add(d.toLocaleDateString(lang, { weekday: "short" }), d.toLocaleDateString(lang, { weekday: "long" }), true);
  }
  for (let i = 0; i < 12; i++) {
    const d = new Date(2026, i, 15), of = (month: "short" | "long") => new Intl.DateTimeFormat(lang, { day: "numeric", month }).formatToParts(d).find((p) => p.type === "month")!.value;
    add(of("short"), of("long"));
  }
  return out;
}

/** "19/07/2026" as this language writes a date: which of the three is the day, the month and the year. */
function writtenDates(lang: AppLang): [RegExp, (m: string[]) => string] | null {
  const kinds = new Intl.DateTimeFormat(lang, { day: "2-digit", month: "2-digit", year: "numeric" }).formatToParts(new Date(2026, 6, 19)), at = kinds.filter((p) => ["day", "month", "year"].includes(p.type)).map((p) => p.type);
  if (at.length !== 3) return null;
  const re = new RegExp(kinds.map((p) => (p.type === "year" ? "(\\d{4})" : p.type === "literal" ? escape(p.value).replace(/ /g, "\\s") : "(\\d{1,2})")).join(""), "gu");
  return [re, (m) => {
    const of = (k: string) => Number(m[at.indexOf(k as never) + 1]);
    return firstOf(lang, new Date(of("year"), of("month") - 1, of("day")).toLocaleDateString(lang, { day: "numeric", month: "long", year: "numeric" }));
  }];
}

export class Aloud {
  private dates: ReturnType<typeof writtenDates>;
  private names: [RegExp, string][];
  private own: [RegExp, string][];
  private helps: RegExp[] = [];
  private and: string;
  /** `own`: the short forms of the pages in this language, and what they stand for (lang/*.json, "aloud"). */
  constructor(lang: AppLang, d: Dict, own: [string, string][] = []) {
    this.names = longNames(lang);
    this.dates = writtenDates(lang);
    this.own = own.map(([re, to]) => [new RegExp(re, "gu"), to]);
    // "Splats + assists": the word of the language between two things; nothing where the words are not apart.
    this.and = NO_SPACE.test(lang) ? "" : new Intl.ListFormat(lang, { type: "conjunction" }).formatToParts(["x", "z"])[1].value.trim();
    // The explanations of the pages (every text whose key says so): only read when there is nothing else.
    const walk = (o: unknown, key: string) => {
      if (typeof o === "string") {
        if (/(help|note|how|legend|lead|hint)\w*$/i.test(key) && o.length > 24) this.helps.push(new RegExp(`^${o.split(/\{\w+\}/).map((x) => escape(x.replace(/[\s\u00a0\u202f]+/g, " "))).join(".*?")}$`, "u"));
      } else if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) walk(v, k);
    };
    walk(d, "");
  }
  isHelp = (s: string) => s.length > 24 && this.helps.some((re) => re.test(s));

  /** One text of a page as it is said. */
  text(s: string): string {
    let t = ` ${s.replace(/[\u202f\u00a0]/g, " ").replace(/★{2,}/g, (m) => `${m.length}★`)} `;
    if (this.dates) t = t.replace(this.dates[0], (...m) => this.dates![1](m as string[]));
    for (const [re, to] of this.own) t = t.replace(re, to);
    for (const [re, to] of this.names) t = t.replace(re, to);
    // "4 %, =" and "50 = your usual": a sign that is only for the eye.
    t = t.replace(/\s=(?=\s*(?:[.,)]|$))/g, "").replace(/\s=\s/g, ", ").replace(/±(?=\d)/g, "");
    if (this.and) t = t.replace(/(?<=\p{L}) \+ (?=\p{L})/gu, ` ${this.and} `);
    return t.replace(/\s*·\s*/g, ", ").replace(/\s*→\s*/g, ", ").replace(/[✎›‹←→⟶▾▴⇄]/g, " ").replace(/(?<=\d) (?=\d{3}(?!\d))/g, "").replace(/(?<=\d)\*/g, "").replace(/\s+/g, " ").replace(/\s+,/g, ",").replace(/,(\s*,)+/g, ",").replace(/^[\s,]+|[\s,:]+$/g, "");
  }

  /**
   * A block in sentences. `names`: what the question names (a rule, a map, a line): the rows about them come first, and
   * alone when there are some.
   */
  sentences(b: Block, names: string[] = [], label: string | null = null): string[] {
    const low = (s: string) => s.toLocaleLowerCase(), wanted = names.map(low), hits = (s: string) => wanted.some((n) => low(s).includes(n));
    if (label) {
      const l = b.lines.find((x) => x[0] === label && x.length > 1);
      if (l) return [this.pair(l[0], l.slice(1).join(", "))];
    }
    const { rows, head } = table(b.lines), out: string[] = [], help: string[] = [];
    if (rows.length) {
      const col = head ? head.findIndex((h, i) => i > 0 && hits(h)) : -1, mine = wanted.length ? rows.filter((r) => hits(r[0])) : [];
      if (col > 0 && !mine.length) return rows.filter((r) => r[col] && r[col] !== "—").map((r) => this.pair(r[0], r[col]));
      if (mine.length) return mine.map((r) => this.row(r, head));
    }
    for (const l of b.lines) {
      if (l === head || (rows.length && rows.includes(l))) continue;
      // "+ Add a mark" is a button.
      const free = l.filter((x) => !this.isHelp(x) && !/^\+ \p{L}/u.test(x));
      help.push(...l.filter((x) => this.isHelp(x)).map((x) => this.text(x)));
      if (free.length) out.push(...this.line(free));
    }
    // Statements first ("Surtout au temps, sans KO"), then the table, then what explains it.
    const all = [...out, ...rows.map((r) => this.row(r, head))].map(dot).filter((s) => /[\p{L}\d]/u.test(s));
    const mine = wanted.length ? all.filter(hits) : [];
    return mine.length ? mine : all.length ? all : help.map(dot);
  }
  private pair = (name: string, value: string) => dot(`${this.text(name)} : ${this.text(value)}`);
  private row(r0: string[], head: string[] | null): string {
    const r = !head && r0.length === 2 && isFigure(r0[0]) && !isFigure(r0[1]) ? [r0[1], r0[0]] : r0;
    const cells = r.slice(1).map((v, i) => (v === "—" ? "" : head?.[i + 1] && !low1(head[i + 1], v) ? `${this.text(head[i + 1])} ${this.text(v)}` : this.text(v))).filter((x, i, all) => x && all.indexOf(x) === i);
    return dot(cells.length ? `${this.text(r[0])} : ${cells.join(", ")}` : this.text(r[0]));
  }
  /** A line that is not of a table: a name and its value, or a statement and what goes with it. */
  private line(l: string[]): string[] {
    if (l.length === 1) return [this.text(l[0])];
    if (l.length === 2 && isFigure(l[0]) !== isFigure(l[1])) {
      const [name, v] = isFigure(l[0]) ? [l[1], l[0]] : l;
      return v === "—" ? [this.text(name)] : [`${this.text(name)} : ${this.text(v)}`];
    }
    if (l.length === 2 && !isFigure(l[0])) return [l[1].length < 40 ? `${this.text(l[0])} : ${this.text(l[1])}` : `${this.text(l[0])}. ${this.text(l[1])}`];
    // A chart: as many figures as names ("10, 22", "Early KO, Late KO"), or its axis, which says nothing aloud.
    const nums = l.filter(isBare), names = l.filter((x) => !isBare(x));
    if (nums.length >= 3 && nums.length === names.length) return names.map((n, i) => `${this.text(n)} : ${this.text(nums[i])}`);
    if (nums.length >= 4) l = names.filter((x) => x.length > 14);
    else if (l.length >= 6 && l.every((x) => !/\d/.test(x))) l = l.filter((x) => x.length > 14);
    // A name, then what is known of it: "Splat Zones", "71 %, 24 matches", "2,051.6".
    return [l.filter((x) => x !== "—").map((x) => this.text(x)).filter(Boolean).join(", ")];
  }
}
/** A figure on its own, or a time on an axis. */
const isBare = (s: string) => /^[\d\s.,:%+–−-]+$/.test(s);
const low1 = (a: string, b: string) => b.toLocaleLowerCase().includes(a.toLocaleLowerCase());
/** A sentence ends with a dot. "K/A/D" before "3 splats, 4 assists" says nothing more, nor "#" before a place, nor the dot of a title. */
const dot = (s0: string) => {
  const s = s0.replace(/(?<![\p{L}\p{N}])\p{L} ?\/ ?\p{L} ?\/ ?\p{L} (?:: )?(?=\D{0,8}\d)/gu, "").replace(/#\s*(?=[\d第])/gu, "").replace(/[.。]\s*:/g, " :").trim();
  return /[.!?…。！？]$/u.test(s) ? s : `${s}.`;
};

/** The rows of the longest run of lines that have as many pieces, and the names of its columns. */
export function table(lines: string[][]): { rows: string[][]; head: string[] | null } {
  let best: [number, number] = [0, 0];
  for (let i = 0; i < lines.length;) {
    let j = i + 1;
    while (j < lines.length && lines[j].length === lines[i].length) j++;
    if (lines[i].length >= 2 && j - i > best[1] - best[0]) best = [i, j];
    i = j;
  }
  const run = lines.slice(...best);
  if (run.length < 2) return { rows: [], head: null };
  const first = run[0], named = first.length >= 3 && first.every((x) => !isFigure(x)) && run.slice(1).some((r) => r.slice(1).some(isFigure));
  // The names of the columns may be a line of another length just before (a cell of the corner left empty).
  const above = lines[best[0] - 1];
  if (named) return { rows: run.slice(1), head: first };
  return { rows: run, head: above && first.length > 2 && above.length === first.length - 1 && above.every((x) => !isFigure(x)) ? ["", ...above] : null };
}
