// Synthetic team rows: one match = 8 rows (4 mine incl. self, 4 enemies).
import type { TeamRow } from "../../app/analyze/performance.ts";

let n = 0;
export function match(
  outcome: "win" | "loss",
  self: Partial<TeamRow> = {},
  opts: { durationSec?: number; enemyWeapons?: string[]; allyWeapons?: string[]; at?: string } = {},
): TeamRow[] {
  const key = `20261201T${String(100000 + n++).slice(-6)}_k`;
  const base = {
    key, outcome, rule: "zones" as const, mode: "x" as const, durationSec: opts.durationSec ?? 300,
    playedAt: opts.at ?? "2026-12-01T20:00:00Z", uid: null, nameId: "0000",
  };
  const p = (team: "mine" | "other1", isSelf: boolean, i: number, weaponId: string, extra: Partial<TeamRow> = {}): TeamRow => ({
    ...base, team, isSelf, name: `P${team}${i}`, weaponId, weaponName: weaponId, specialId: null, specialName: null, kills: 5, assists: 2, deaths: 5, specials: 2, paint: 1000,
    ...extra,
  });
  const allies = opts.allyWeapons ?? ["V2VhcG9uLTQw", "V2VhcG9uLTQw", "V2VhcG9uLTQw"];
  const enemies = opts.enemyWeapons ?? ["V2VhcG9uLTQw", "V2VhcG9uLTQw", "V2VhcG9uLTQw", "V2VhcG9uLTQw"];
  return [
    p("mine", true, 0, "V2VhcG9uLTUw", self),
    ...allies.map((w, i) => p("mine", false, i + 1, w)),
    ...enemies.map((w, i) => p("other1", false, i, w)),
  ];
}
