// Display names in the app language, with fallbacks: English (US), then the name stored with the match.
// Titles are rebuilt in the app language from the game text (see titles.ts).
import type { Lexicon, Repo } from "../db/repo.ts";
import type { Award } from "../types.ts";
import { awardDict, awardForRule, medalKind, medalsOf } from "../analyze/medals.ts";
import type { AppLang } from "../lang.ts";
import type { LexKind } from "./extract.ts";
import { translateTitle } from "./titles.ts";
import { isVsStage } from "./stages.ts";

export class Localizer {
  private other: AppLang;
  private titleCache = new Map<string, string | null>();
  private dict: Map<string, string> | null = null;
  constructor(private lex: Lexicon, readonly lang: AppLang) {
    this.other = lang === "en-US" ? "en-GB" : "en-US";
  }

  /** A splashtag title in the app language; `from` is the language it was fetched in, when known. */
  title(byname: string | null | undefined, from?: AppLang | null): string | null {
    if (!byname) return byname ?? null;
    const k = `${from ?? ""}|${byname}`;
    if (!this.titleCache.has(k)) this.titleCache.set(k, translateTitle(byname, this.lang, this.lex.titles ?? new Map(), from));
    return this.titleCache.get(k)!;
  }

  name(kind: LexKind, key: string | null | undefined, fallback: string): string {
    if (!key) return fallback;
    return this.lex.names.get(`${kind}|${key}|${this.lang}`) ?? this.lex.names.get(`${kind}|${key}|${this.other}`) ??
      fallback;
  }

  /** Every id the game text names, in this language or English: all the stages, met or not. */
  known(kind: LexKind): string[] {
    const out = new Set<string>();
    for (const k of this.lex.names.keys()) {
      const [a, id, lang] = k.split("|");
      if (a === kind && (lang === this.lang || lang === this.other)) out.add(id);
    }
    return [...out];
  }

  /** Medal name → award id, from every language loaded. */
  awardDict(): Map<string, string> {
    return this.dict ??= awardDict([...(this.lex.awards ?? new Map()).values()]);
  }

  /** Whether a match earned an objective medal, and the first splat. */
  medals(awards: Award[] | undefined) {
    return medalsOf(awards ?? [], this.awardDict());
  }

  /**
   * A match's medals, named in the app language when the game text has it, else as SplatNet named them. The
   * match's mode picks between medals that share a name in the language SplatNet answered in.
   */
  awardList(awards: Award[] | undefined, rule?: string | null) {
    const mine = this.lex.awards?.get(this.lang) ?? this.lex.awards?.get(this.other);
    return (awards ?? []).map((a) => {
      const found = this.awardDict().get(a.name.trim());
      const id = found ? awardForRule(found, rule, (x) => !!mine?.[x]) : null;
      return { name: (id && mine?.[id]) || a.name, gold: a.gold, kind: medalKind(id) };
    });
  }

  /** URL of the locally cached image, or null when none is known. */
  img(kind: LexKind, key: string | null | undefined): string | null {
    if (!key) return null;
    const k = this.lex.images.get(`${kind}|${key}`) ?? (kind === "stage" ? this.lex.images.get(`stageL|${key}`) : undefined);
    return k ? `/img/${k}` : null;
  }

  /** The largest picture of a map that is really on this PC: on air, a missing picture would be a hole. */
  stagePhoto(id: string | null | undefined, has: (key: string) => boolean): string | null {
    const k = id ? [this.lex.images.get(`stageL|${id}`), this.lex.images.get(`stage|${id}`)].find((x) => x && has(x)) : null;
    return k ? `/img/${k}` : null;
  }
}

// deno-lint-ignore no-explicit-any
type Json = any;

/** splatoon3.ink locale files name every stage, keyed by the SplatNet stage id: the versus ones, not Salmon Run's. */
export function seedFromLocale(repo: Repo, lang: AppLang, locale: Json) {
  const stages = locale?.stages ?? {};
  repo.upsertNames(
    lang,
    Object.entries(stages).filter(([key]) => isVsStage(key)).map(([key, v]) => ({ kind: "stage", key, name: String((v as Json)?.name ?? "") })),
  );
}
