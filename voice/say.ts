// How SPLATS says things (1.9.2): the sentences of lang/<language>.json ("say"), each with several ways of being said, their
// figures, and the matches they are about put into words ("en Zones, sur Manta Maria, cette semaine").
import { type Dict, dict } from "splats/i18n_server.ts";
import type { AppLang } from "splats/lang.ts";
import type { Localizer } from "splats/lexicon/localize.ts";
import type { Rule } from "splats/types.ts";
import { type Mood, type Part, type Pick, WAYS } from "splats/coach/voice.ts";
import { tell } from "./langs.ts";
import type { Filter } from "./meaning.ts";
import type { Speech } from "./understand.ts";

/** The first of a month, as it is said: "le 1er décembre". */
export const firstOf = (lang: AppLang, date: string) => (lang.startsWith("fr") ? date.replace(/(^|\s)1 (?=\p{L})/u, "$11er ") : date);

export class Teller {
  readonly d: Dict;
  constructor(readonly l: Speech, readonly lang: AppLang, readonly loc: Localizer, readonly pick: Pick, private stages: Map<string, string>) {
    this.d = dict(lang);
  }
  has = (key: string) => !!this.l.say[key];
  /** One of the ways of saying it. */
  say(key: string, vars: Record<string, unknown> = {}): string {
    const ways = this.l.say[key].split(WAYS), s = tidy(tell(this.lang, ways[Math.min(ways.length - 1, this.pick(`m.${key}`, ways.length))], vars));
    return s.charAt(0).toLocaleUpperCase(this.lang) + s.slice(1);
  }
  /** A piece of a sentence: no capital letter. */
  bit(key: string, vars: Record<string, unknown> = {}): string {
    const ways = this.l.say[key].split(WAYS);
    return tidy(tell(this.lang, ways[Math.min(ways.length - 1, this.pick(`m.${key}`, ways.length))], vars));
  }
  part = (mood: Mood, key: string, vars?: Record<string, unknown>): Part => ({ mood, text: this.say(key, vars) });

  /** Two names side by side. */
  pair = (a: string, b: string) => `${a}${this.lang === "ja-JP" ? "、" : NO_SPACE.test(this.lang) ? "，" : ", "}${b}`;
  /** As players say it: "Tower", not "Tower Control". */
  rule = (r: Rule) => this.d.rulesShort[r as keyof Dict["rulesShort"]] ?? this.d.rules[r] ?? r;
  /** A weapon by its name, or any of a kind: "un fusil", "mit einem Konzentrator" where the words before it change it. */
  weapon = (id: string, dflt = "", form = "") => (id.startsWith("class:") ? this.l.say[`cls.${id.slice(6)}${form}`] ?? this.l.say[`cls.${id.slice(6)}`] ?? id : this.loc.name("weapon", id, dflt));
  stage = (id: string) => this.loc.name("stage", id, this.stages.get(id) ?? id);
  n0 = (v: number) => Math.round(v).toLocaleString(this.lang);
  n1 = (v: number) => (Math.abs(v) >= 100 ? this.n0(v) : v.toLocaleString(this.lang, { maximumFractionDigits: 1 }));
  pct = (v: number) => Math.round(v * 100);
  /** "58 %" or "58%", as the language writes it. */
  pc = (v: number) => v.toLocaleString(this.lang, { style: "percent" }).replace(/[\u00a0\u202f]/g, " ");
  clock = (t: Date) => t.toLocaleTimeString(this.lang, { hour: "numeric", minute: "2-digit" });
  /** "mardi 22 décembre", "aujourd'hui", "hier". */
  day(t: Date, now: Date): string {
    const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), back = Math.round((start(now) - start(t)) / 86_400_000);
    if (back === 0 || back === 1) return this.l.say[back ? "when.yesterday" : "when.day"];
    // "mardi", but "le 3 décembre": each language has its own small word.
    return tell(this.lang, this.l.say[back < 7 ? "when.recent" : "when.date"] ?? "{v}", { v: firstOf(this.lang, t.toLocaleDateString(this.lang, back < 330 ? { weekday: back < 7 ? "long" : undefined, day: "numeric", month: "long" } : { day: "numeric", month: "long", year: "numeric" })) });
  }
  /** An hour of the day: "23 heures", "11 PM"; the other languages have their word in the sentence. */
  hour(h: number): string {
    if (this.lang.startsWith("fr")) return h === 0 ? "minuit" : h === 12 ? "midi" : `${h} heure${h > 1 ? "s" : ""}`;
    return this.lang.startsWith("en") ? new Date(2026, 0, 1, h).toLocaleTimeString(this.lang, this.lang === "en-US" ? { hour: "numeric" } : { hour: "2-digit", minute: "2-digit" }) : String(h);
  }
  weekday = (i: number) => new Date(2026, 1, 1 + i).toLocaleDateString(this.lang, { weekday: "long" }); // 1 February 2026 was a Sunday

  /** The filters of a question, in words. */
  where(f: Filter): string {
    const s = this.l.say, out: string[] = [], add = (key: string, vars: Record<string, unknown>) => out.push(tell(this.lang, s[key], vars));
    if (f.rule) add("f.rule", { v: this.rule(f.rule) });
    if (f.mode) add("f.mode", { v: this.d.modes[f.mode as keyof Dict["modes"]] ?? f.mode });
    if (f.map) add("f.map", { v: this.stage(f.map) });
    for (const k of ["weapon", "foe", "ally"] as const) {
      const id = f[k], any = !!id?.startsWith("class:");
      if (id) add(any && s[`f.${k}.class`] ? `f.${k}.class` : `f.${k}`, { v: this.weapon(id, "", any && k !== "foe" ? ".with" : "") });
    }
    if (f.after) add("f.after", { n: f.after });
    const named = f.when?.match(/^(wd|mo)(\d+)$/), k = Number(named?.[2]);
    if (named) add(`when.${named[1]}`, { v: named[1] === "wd" ? this.weekday(k) : new Date(2026, k, 15).toLocaleDateString(this.lang, { month: "long" }) });
    else if (f.when) out.push(s[`when.${f.when}`]);
    if (f.n) add("f.n", { n: f.n });
    return out.join(NO_SPACE.test(this.lang) ? "" : " ");
  }
}
export const NO_SPACE = /^(ja|zh)/;
/** A sentence whose "{where}" was empty: no comma left alone at its start, no double space. */
export const tidy = (s: string) => s.replace(/\s+/g, " ").replace(/^[\s,、，]+/, "").replace(/ ([,.、。，])(?=\s|$)/g, "$1").replace(/,\s*([,.])/g, "$1").replace(/([?!…])\./g, "$1").trim();
export const clean = (parts: Part[]) => parts.filter((p) => p.text);
