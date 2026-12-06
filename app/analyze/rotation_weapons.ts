// Which of your weapons to take for a rotation (idea 2, 1.2): your record with each weapon on its rule and its
// maps; small samples are pulled toward your record on the rule, so 3 lucky wins do not top the list.
import type { MatchRow, Rule } from "../types.ts";

const RANKED = new Set(["x", "anarchy_open", "anarchy_series", "challenge"]);
/** Matches with a weapon on the rule before it is suggested. */
export const ROT_MIN_RULE = 5;
const K = 6;

export type RotationWeapon = {
  weaponId: string;
  weaponName: string;
  /** Matches and wins with it on this rule and these maps. */
  n: number;
  wins: number;
  /** Matches with it on the rule, all maps. */
  ruleN: number;
  /** Expected win rate on these maps, 0..1. */
  score: number;
};

export function weaponsForRotation(rows: MatchRow[], rule: Rule, stageIds: string[], top = 3): RotationWeapon[] {
  const own = rows.filter((r) => r.rule === rule && (rule === "turf" ? r.mode === "turf" : RANKED.has(r.mode)) &&
    (r.outcome === "win" || r.outcome === "loss"));
  if (!own.length) return [];
  const pRule = own.filter((r) => r.outcome === "win").length / own.length;
  const stages = new Set(stageIds);
  const byWeapon = new Map<string, MatchRow[]>();
  for (const r of own) byWeapon.set(r.weaponId, [...(byWeapon.get(r.weaponId) ?? []), r]);
  const out: RotationWeapon[] = [];
  for (const [weaponId, ms] of byWeapon) {
    if (ms.length < ROT_MIN_RULE) continue;
    const wr = ms.filter((r) => r.outcome === "win").length;
    const pWeapon = (wr + K * pRule) / (ms.length + K);
    const here = ms.filter((r) => stages.has(r.stageId));
    const wins = here.filter((r) => r.outcome === "win").length;
    out.push({
      weaponId, weaponName: ms.at(-1)!.weaponName, n: here.length, wins, ruleN: ms.length,
      score: (wins + K * pWeapon) / (here.length + K),
    });
  }
  return out.sort((a, b) => b.score - a.score || b.n - a.n).slice(0, top);
}
