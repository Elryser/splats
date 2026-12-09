// Attaches published replay codes (SplatNet ReplayQuery) to stored matches, and reports every replay it could not attach.
// ReplayQuery ids do not always follow the battle-list format, so a replay is matched, in order, by:
// the battle id, the timestamp written inside its id, then the stored match played nearest to it (within a minute).
import type { Repo } from "../db/repo.ts";
import type { RawReplay } from "./source.ts";
import { parseBattleId } from "./match_key.ts";

export type ReplayMiss = {
  reason: "no_id" | "unknown_id" | "not_stored";
  playedTime: string | null;
  /** The decoded id with player ids and uuids masked, to see its format in a diagnostic. */
  idShape?: string | null;
  /** Seconds between this replay and the nearest stored match, when the replay has a time. */
  nearestSec?: number | null;
};
export type ReplayReport = { at: string; listed: number; attached: number; unmatched: ReplayMiss[] };

const NEAR_SEC = 60;

function decodeId(id: string): string | null {
  for (const s of [id, id.replace(/-/g, "+").replace(/_/g, "/")]) {
    try {
      return atob(s);
    } catch { /* try the next form */ }
  }
  return null;
}

function shape(plain: string | null): string | null {
  if (!plain) return null;
  return plain
    .replace(/u-[a-z0-9]+/gi, "u-*")
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "<uuid>")
    .slice(0, 160);
}

export function attachReplays(repo: Repo, accountId: string, replays: RawReplay[], now: Date): ReplayReport {
  const report: ReplayReport = { at: now.toISOString(), listed: replays.length, attached: 0, unmatched: [] };
  for (const r of replays) {
    let key: string | null = null;
    let parsed = false;
    const plain = r.battleId ? decodeId(r.battleId) : null;
    if (r.battleId) {
      try {
        const k = parseBattleId(r.battleId).key;
        parsed = true;
        if (repo.hasMatch(accountId, k)) key = k;
      } catch { /* other formats below */ }
    }
    const ts = plain ? /(\d{8}T\d{6})/.exec(plain)?.[1] : undefined;
    if (!key && ts) key = repo.findMatchByTimestamp(accountId, ts);
    if (!key && r.playedTime) key = repo.findMatchNear(accountId, r.playedTime, NEAR_SEC);
    if (key) {
      repo.setReplay(accountId, key, r.code, now);
      report.attached++;
      continue;
    }
    const reason = !r.battleId && !r.playedTime ? "no_id" : r.battleId && !parsed ? "unknown_id" : "not_stored";
    report.unmatched.push({
      reason,
      playedTime: r.playedTime,
      idShape: shape(plain),
      nearestSec: r.playedTime ? repo.nearestMatchSec(accountId, r.playedTime) : null,
    });
  }
  return report;
}
