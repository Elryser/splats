// Feeds the lexicon (names and image keys) from one raw match and queues its images for download.
import type { Repo } from "../db/repo.ts";
import type { AppLang } from "../lang.ts";
import type { VsInfo } from "../collect/source.ts";
import { type ImageCache, imageKey } from "../images/cache.ts";
import { extractLexicon } from "./extract.ts";

export function learn(repo: Repo, images: ImageCache | null, lang: AppLang, info: VsInfo) {
  const lex = extractLexicon(info);
  repo.upsertNames(lang, lex.names);
  const imgs: { kind: string; key: string; img: string }[] = [];
  for (const i of lex.images) {
    const k = images ? images.want(i.url) : imageKey(i.url);
    if (k) imgs.push({ kind: i.kind, key: i.key, img: k });
  }
  repo.upsertImages(imgs);
}
