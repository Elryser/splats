// Your friends (1.2): what they are playing now, and your record beside them from the matches SPLATS kept.
// The friend list gives a Splatoon name but no #id, so matches are found by name.
import type { TeamRow } from "./performance.ts";

export type FriendRecord = { with: number; wins: number; losses: number; against: number; last: string };

export function friendRecords(rows: TeamRow[], names: string[]): Map<string, FriendRecord> {
  const wanted = new Set(names);
  const out = new Map<string, FriendRecord>();
  for (const r of rows) {
    if (r.isSelf || !wanted.has(r.name)) continue;
    const f = out.get(r.name) ?? { with: 0, wins: 0, losses: 0, against: 0, last: r.playedAt };
    if (r.team === "mine") {
      f.with++;
      if (r.outcome === "win") f.wins++;
      else if (r.outcome === "loss") f.losses++;
    } else f.against++;
    if (r.playedAt > f.last) f.last = r.playedAt;
    out.set(r.name, f);
  }
  return out;
}
