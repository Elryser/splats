import type { Repo } from "../db/repo.ts";
import type { Archive } from "./archive.ts";
import type { VsInfo } from "./source.ts";
import { RANKED_RULES } from "../types.ts";

/**
 * X Power after each X match: the next match of the same rule starts from it, and the newest match of a rule
 * takes the measurement result once SplatNet marks the measurement COMPLETED. Initial (placement) series stay null.
 */
export async function recomputeXp(repo: Repo, archive: Archive, accountId: string): Promise<void> {
  for (const rule of RANKED_RULES) {
    const rows = repo.xMatchesByRule(accountId, rule);
    for (let i = 0; i < rows.length; i++) {
      // Settled long ago: its file is not opened again (1.9.4: thousands of matches can come in at once).
      if (rows[i].xpAfter != null && rows[i + 1]?.xpBefore === rows[i].xpAfter) continue;
      const raw = (await archive.read(accountId, rows[i].key)) as VsInfo | null;
      const m = raw?.groupInfo?.xMatchMeasurement ?? null;
      let after: number | null = null;
      if (!m?.isInitial) {
        const next = rows[i + 1];
        if (next && next.xpBefore != null) after = next.xpBefore;
        else if (!next && m?.state === "COMPLETED") after = m.xPowerAfter ?? null;
      }
      if (after !== rows[i].xpAfter) repo.setXpAfter(accountId, rows[i].key, after);
    }
  }
}
