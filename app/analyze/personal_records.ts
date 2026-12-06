// Personal records: the best you have done in a match, in a row, in a session, and your peak powers.
import type { MatchRow } from "../types.ts";
import { buildSessions } from "./sessions.ts";

export type PersonalRecord = {
  /** kills, ka, specials, paint, winStreak, session, xp:<rule>, seriesPower. */
  id: string;
  value: number;
  at: string;
  /** The match it was set in (match records), else null. */
  key: string | null;
  weaponId: string | null;
  weaponName: string | null;
};

function best(rows: MatchRow[], id: string, v: (r: MatchRow) => number | null): PersonalRecord | null {
  let top: MatchRow | null = null, tv = -Infinity;
  for (const r of rows) {
    const x = v(r);
    if (x != null && x > tv) (top = r, tv = x);
  }
  return top ? { id, value: tv, at: top.playedAt, key: top.key, weaponId: top.weaponId, weaponName: top.weaponName } : null;
}

export function buildRecords(rows: MatchRow[], gapMin: number): PersonalRecord[] {
  const ok = rows.filter((r) => r.outcome !== "excluded").sort((a, b) => a.playedAt.localeCompare(b.playedAt));
  const out: (PersonalRecord | null)[] = [
    best(ok, "kills", (r) => r.kills),
    best(ok, "ka", (r) => (r.kills == null ? null : r.kills + (r.assists ?? 0))),
    best(ok, "specials", (r) => r.specials),
    best(ok, "paint", (r) => r.paint),
    best(ok, "seriesPower", (r) => r.seriesPower),
  ];
  for (const rule of new Set(ok.filter((r) => r.mode === "x").map((r) => r.rule))) {
    out.push(best(ok.filter((r) => r.mode === "x" && r.rule === rule), `xp:${rule}`, (r) => {
      const xs = [r.xpBefore, r.xpAfter].filter((v): v is number => v != null);
      return xs.length ? Math.max(...xs) : null;
    }));
  }
  let run = 0, top = 0, topAt = "";
  for (const r of ok) {
    run = r.outcome === "win" ? run + 1 : 0;
    if (run > top) (top = run, topAt = r.playedAt);
  }
  if (top) out.push({ id: "winStreak", value: top, at: topAt, key: null, weaponId: null, weaponName: null });
  const sessions = buildSessions(ok, gapMin, new Date(0));
  let bs: (typeof sessions)[number] | null = null;
  for (const s of sessions) if (!bs || s.wins - s.losses > bs.wins - bs.losses) bs = s;
  if (bs && bs.wins - bs.losses > 0) out.push({ id: "session", value: bs.wins - bs.losses, at: bs.start, key: null, weaponId: null, weaponName: null });
  return out.filter((r): r is PersonalRecord => r !== null);
}

/** Records beaten since the stored values (strictly better); none when nothing was stored yet. */
export function newRecords(stored: Record<string, number> | null, now: { id: string; value: number }[]) {
  if (!stored) return [];
  return now.filter((r) => stored[r.id] != null && r.value > stored[r.id]).map((r) => ({ ...r, old: stored[r.id] }));
}
