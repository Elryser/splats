// Pressure in X and Series sets (X: first to 3 wins or 3 losses; Series: 5 wins or 3 losses): win % when the
// next result decides the set, against the other matches, and how the sets ended.
import type { MatchRow } from "../types.ts";
import { type WinRate, winRate } from "./stats.ts";

/** matchPoint: one win from taking the set; elimination: one loss from losing it; final: both at once. */
export type SetKind = "matchPoint" | "elimination" | "final" | "other";
export const SET_KINDS: SetKind[] = ["matchPoint", "elimination", "final", "other"];

export type Decisive = {
  mode: "x" | "anarchy_series";
  kinds: Record<SetKind, WinRate>;
  /** Final scores of finished sets, most frequent first ("3-0", "2-3"…). */
  sets: { result: string; n: number }[];
  setsWon: number;
  setsLost: number;
};

/** What was at stake before the match (its set counts minus its own result); null outside sets and placements. */
export function setKind(r: MatchRow): SetKind | null {
  const s = r.set;
  if (!s || s.placement || r.outcome === "excluded") return null;
  const wb = s.wins - (r.outcome === "win" ? 1 : 0), lb = s.losses - (r.outcome === "loss" ? 1 : 0);
  const mp = wb === s.maxWins - 1, el = lb === s.maxLosses - 1;
  return mp && el ? "final" : mp ? "matchPoint" : el ? "elimination" : "other";
}

export function buildDecisive(rows: MatchRow[]): Decisive[] {
  return (["x", "anarchy_series"] as const).map((mode) => {
    const ms = rows.filter((r) => r.mode === mode && setKind(r) !== null);
    const kinds = Object.fromEntries(SET_KINDS.map((k) => [k, winRate(ms.filter((r) => setKind(r) === k))])) as Record<SetKind, WinRate>;
    const ends = ms.filter((r) => r.set!.wins === r.set!.maxWins || r.set!.losses === r.set!.maxLosses);
    const count = new Map<string, number>();
    for (const r of ends) count.set(`${r.set!.wins}-${r.set!.losses}`, (count.get(`${r.set!.wins}-${r.set!.losses}`) ?? 0) + 1);
    return {
      mode,
      kinds,
      sets: [...count].map(([result, n]) => ({ result, n })).sort((a, b) => b.n - a.n),
      setsWon: ends.filter((r) => r.set!.wins === r.set!.maxWins).length,
      setsLost: ends.filter((r) => r.set!.losses === r.set!.maxLosses).length,
    };
  });
}
