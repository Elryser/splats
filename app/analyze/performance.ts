// Per-minute stats and your share of your team (spec §8): stat / (duration / 60), matches under 60 s left out.
import type { Mode, Outcome, Rule } from "../types.ts";
import { put } from "./group.ts";

export type TeamRow = {
  key: string;
  outcome: Outcome;
  rule: Rule;
  mode: Mode;
  durationSec: number;
  playedAt: string;
  team: "mine" | "other1" | "other2";
  isSelf: boolean;
  uid: string | null;
  name: string;
  nameId: string | null;
  weaponId: string;
  weaponName: string;
  specialId: string | null;
  specialName: string | null;
  kills: number | null;
  assists: number | null;
  deaths: number | null;
  specials: number | null;
  paint: number;
  /** Wore the top 500 crown in this match (1.3.15). */
  crown?: boolean;
};

export const MIN_DURATION_SEC = 60;
type Stat = "kills" | "assists" | "deaths" | "specials" | "paint";
const STATS: Stat[] = ["kills", "assists", "deaths", "specials", "paint"];

/** Rows grouped by match, only matches of at least a minute where your own row has stats. */
export function byMatch(rows: TeamRow[]): { self: TeamRow; mates: TeamRow[]; enemies: TeamRow[] }[] {
  const m = new Map<string, TeamRow[]>();
  for (const r of rows) put(m, r.key, r);
  const out = [];
  for (const rs of m.values()) {
    const self = rs.find((r) => r.isSelf);
    if (!self || self.durationSec < MIN_DURATION_SEC || self.kills == null) continue;
    out.push({ self, mates: rs.filter((r) => r.team === "mine" && !r.isSelf), enemies: rs.filter((r) => r.team !== "mine") });
  }
  return out;
}

export function perMinute(r: TeamRow): Record<Stat, number> {
  const min = r.durationSec / 60;
  return Object.fromEntries(STATS.map((s) => [s, (r[s] ?? 0) / min])) as Record<Stat, number>;
}

export function buildPerformance(rows: TeamRow[]) {
  const ms = byMatch(rows);
  if (!ms.length) return { n: 0, perMin: null, share: null };
  const totalMin = ms.reduce((a, m) => a + m.self.durationSec / 60, 0);
  const sum = (f: (m: typeof ms[number]) => number) => ms.reduce((a, m) => a + f(m), 0);
  const perMin = Object.fromEntries(STATS.map((s) => [s, sum((m) => m.self[s] ?? 0) / totalMin])) as Record<Stat, number>;
  const share = (s: "kills" | "deaths" | "paint") => {
    const mine = sum((m) => m.self[s] ?? 0);
    const team = mine + sum((m) => m.mates.reduce((a, r) => a + (r[s] ?? 0), 0));
    return team ? mine / team : 0;
  };
  return { n: ms.length, perMin, share: { kills: share("kills"), deaths: share("deaths"), paint: share("paint") } };
}
