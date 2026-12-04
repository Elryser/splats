// Display names in the app language, with fallbacks: the other language, then the name stored with the match.
import type { Lexicon, Repo } from "../db/repo.ts";
import type { AppLang } from "../lang.ts";
import type { LexKind } from "./extract.ts";

export class Localizer {
  private other: AppLang;
  constructor(private lex: Lexicon, readonly lang: AppLang) {
    this.other = lang === "fr" ? "en" : "fr";
  }

  name(kind: LexKind, key: string | null | undefined, fallback: string): string {
    if (!key) return fallback;
    return this.lex.names.get(`${kind}|${key}|${this.lang}`) ?? this.lex.names.get(`${kind}|${key}|${this.other}`) ??
      fallback;
  }

  /** URL of the locally cached image, or null when none is known. */
  img(kind: LexKind, key: string | null | undefined): string | null {
    if (!key) return null;
    const k = this.lex.images.get(`${kind}|${key}`);
    return k ? `/img/${k}` : null;
  }
}

// deno-lint-ignore no-explicit-any
type Json = any;

/** splatoon3.ink locale files name every stage, keyed by the SplatNet stage id. */
export function seedFromLocale(repo: Repo, lang: AppLang, locale: Json) {
  const stages = locale?.stages ?? {};
  repo.upsertNames(
    lang,
    Object.entries(stages).map(([key, v]) => ({ kind: "stage", key, name: String((v as Json)?.name ?? "") })),
  );
}
