// One-time rebuild of stored players and of the lexicon from the raw archive, after a schema change.
import type { Repo } from "../db/repo.ts";
import type { Archive } from "./archive.ts";
import type { ImageCache } from "../images/cache.ts";
import type { AppLang } from "../lang.ts";
import type { VsInfo } from "./source.ts";
import { normalizeVs } from "./normalize.ts";
import { learn } from "../lexicon/learn.ts";

export const INDEX_VERSION = "7"; // 3: Series power and set position (1.1); 4: medals (1.3.7); 5: Series ends (1.3.8); 6: crowns (1.3.15); 7: shares of the ground (1.9.4)

/** Returns how many archived matches were reindexed (0 when already done). */
export async function reindex(
  repo: Repo,
  archive: Archive,
  images: ImageCache | null,
  accountId: string,
  lang: AppLang,
): Promise<number> {
  if (repo.getMeta(`index:${accountId}`) === INDEX_VERSION) return 0;
  let n = 0;
  for await (const key of archive.keys(accountId)) {
    const raw = (await archive.read(accountId, key)) as VsInfo | null;
    if (!raw) continue;
    // From stat.ink (1.9.4, import/): what was read then, there is no more in it.
    if ((raw as { type: string }).type === "statink") continue;
    try {
      const m = normalizeVs(raw, accountId, undefined, lang);
      if (repo.hasMatch(accountId, m.key)) {
        repo.replacePlayers(m);
        repo.updateDerived(m);
      }
      learn(repo, images, lang, raw);
      n++;
    } catch {
      // A match the current code cannot read stays as it was.
    }
  }
  repo.setMeta(`index:${accountId}`, INDEX_VERSION);
  return n;
}
