// What the À retenir tab receives (1.3.25): its findings under the Analysis filters, names in the app language,
// and what unlocks soon at your pace.
import type { Repo } from "../db/repo.ts";
import type { Localizer } from "../lexicon/localize.ts";
import type { Filters } from "../types.ts";
import { heatmapOf } from "./heatmap.ts";
import { buildMatchups } from "./matchups.ts";
import { buildFatigue } from "./fatigue.ts";
import { buildSessions } from "./sessions.ts";
import { byMatch } from "./performance.ts";
import { candidates, pick, soonList } from "./insights.ts";
import { trialNow } from "./builds_api.ts";

/** Sessions your pace is taken from (all modes: how long you play is a habit, not a filter). */
const PACE_SESSIONS = 10;

export function insightsPayload(repo: Repo, f: Filters, loc: Localizer, gapMin: number, now = new Date()) {
  const matches = repo.allMatches(f);
  const team = repo.teamRows(f);
  const m = buildMatchups(team);
  const trial = trialNow(repo, f.accountId, loc);
  const findings = pick(candidates({
    heat: heatmapOf(matches),
    enemies: m.enemies,
    overall: m.overall,
    fatigue: buildFatigue(matches, gapMin),
    trial,
  })).map((x) => ({
    ...x,
    stageName: x.stageId ? loc.name("stage", x.stageId, x.stageName ?? "") : undefined,
    stageImg: x.stageId ? loc.img("stage", x.stageId) : undefined,
    weaponName: x.weaponId ? loc.name("weapon", x.weaponId, x.weaponName ?? "") : undefined,
    weaponImg: x.weaponId ? loc.img("weapon", x.weaponId) : undefined,
  }));
  const recent = buildSessions(repo.allMatches({ accountId: f.accountId }), gapMin, now).slice(0, PACE_SESSIONS);
  const perSession = recent.length ? recent.reduce((a, s) => a + s.keys.length, 0) / recent.length : null;
  // The win factors' count: decided matches under these filters (factors.ts).
  const factorsN = byMatch(team).filter((x) => x.self.outcome === "win" || x.self.outcome === "loss").length;
  return { n: m.overall.n, findings, soon: soonList({ factorsN, trial, perSession }) };
}
