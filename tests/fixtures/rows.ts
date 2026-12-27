// Synthetic match rows for analysis tests.
import type { MatchRow } from "../../app/types.ts";

let n = 0;
export function row(at: string, outcome: "win" | "loss", extra: Partial<MatchRow> = {}): MatchRow {
  const ts = at.replace(/[-:]/g, "").slice(0, 15);
  return {
    key: `${ts}_${String(n++).padStart(4, "0")}`, playedAt: at, mode: "x", rule: "zones", stageId: "S1", stageName: "Stage",
    outcome, judgement: outcome === "win" ? "WIN" : "LOSE", knockout: null, durationSec: 300, myScore: 60, theirScore: 40, myPaintRatio: null, theirPaintRatio: null,
    weaponId: "W", weaponName: "Weapon", kills: 5, assists: 2, deaths: 4, specials: 2, paint: 1000, xpBefore: null,
    xpAfter: null, anarchyRank: null, anarchyPointsDelta: null, anarchyPower: null, replayCode: null, replayAt: null, seriesEnd: null, mmr: null, seriesPower: null, set: null, awards: [], ...extra,
  };
}

