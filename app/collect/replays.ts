// Attaches published replay codes (SplatNet ReplayQuery) to stored matches, and reports every replay it could not attach.
import type { Repo } from "../db/repo.ts";
import type { RawReplay } from "./source.ts";
import { parseBattleId } from "./match_key.ts";

export type ReplayMiss = { reason: "no_id" | "unknown_id" | "not_stored"; playedTime: string | null };
export type ReplayReport = { at: string; listed: number; attached: number; unmatched: ReplayMiss[] };

const TOLERANCE_SEC = 2;

export function attachReplays(repo: Repo, accountId: string, replays: RawReplay[], now: Date): ReplayReport {
  const report: ReplayReport = { at: now.toISOString(), listed: replays.length, attached: 0, unmatched: [] };
  for (const r of replays) {
    let key: string | null = null;
    let parsed = false;
    if (r.battleId) {
      try {
        const k = parseBattleId(r.battleId).key;
        parsed = true;
        if (repo.hasMatch(accountId, k)) key = k;
      } catch { /* reported below */ }
    }
    if (!key && r.playedTime) key = repo.findMatchNear(accountId, r.playedTime, TOLERANCE_SEC);
    if (key) {
      repo.setReplay(accountId, key, r.code);
      report.attached++;
      continue;
    }
    const reason = !r.battleId && !r.playedTime ? "no_id" : r.battleId && !parsed ? "unknown_id" : "not_stored";
    report.unmatched.push({ reason, playedTime: r.playedTime });
  }
  return report;
}
