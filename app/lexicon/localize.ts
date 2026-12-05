// Display names in the app language, with fallbacks: English (US), then the name stored with the match.
// Titles are rebuilt in the app language from the game text (see titles.ts).
import type { Lexicon, Repo } from "../db/repo.ts";
import type { AppLang } from "../lang.ts";
import type { LexKind } from "./extract.ts";
import { translateTitle } from "./titles.ts";

export class Localizer {
  private other: AppLang;
  private titleCache = new Map<string, string | null>();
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
