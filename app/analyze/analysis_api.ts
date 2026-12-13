// What the Analysis, Lab and Goals screens receive, names in the app language.
import type { Repo } from "../db/repo.ts";
import type { Localizer } from "../lexicon/localize.ts";
import type { Filters, Rule } from "../types.ts";
import { buildPerformance } from "./performance.ts";
import { winFactors } from "./factors.ts";
import { buildMatchups, recurring, teammates } from "./matchups.ts";
import { compositions, paintHeavy } from "./composition.ts";
import { SMALL_SAMPLE } from "../config.ts";
import { buildDecisive } from "./decisive.ts";
import { buildLab, tagLab } from "./lab.ts";
import { byPatch, type Patch } from "./patches.ts";
import { cleanGoals, type Goals, projectGoal, setPlan } from "./goals.ts";
import { xSets } from "./set_stakes.ts";
import { buildOverview } from "./overview.ts";
import { buildXpSeries } from "./xpseries.ts";
import { seasonOf } from "./seasons.ts";
import { medalSummary } from "./medals.ts";
import { crownStats } from "./crowns.ts";
import { lossProfile } from "./loss_profile.ts";

const RULES: Rule[] = ["zones", "tower", "rainmaker", "clams"];

// Win factors run 200 bootstrap fits: keep the last answers, recomputed when matches or the week change.
const factorCache = new Map<string, ReturnType<typeof winFactors>>();
function weekOf(d: Date) {
  return Math.floor((d.getTime() / 86400000 + 3) / 7); // weeks starting on Monday (UTC)
}

export function analysisPayload(repo: Repo, f: Filters, loc: Localizer, patches: Patch[], noPatch: Filters, now = new Date()) {
  const rows = repo.teamRows(f);
  const keyCount = new Set(rows.map((r) => r.key)).size;
  const ck = `${JSON.stringify(f)}|${keyCount}|${weekOf(now)}`;
  let factors = factorCache.get(ck);
  if (!factors) {
    factors = winFactors(rows);
    factorCache.set(ck, factors);
    if (factorCache.size > 20) factorCache.delete(factorCache.keys().next().value!);
  }
  const m = buildMatchups(rows);
  const weapon = <T extends { weaponId: string; weaponName: string }>(e: T) => ({
    ...e, weaponName: loc.name("weapon", e.weaponId, e.weaponName), weaponImg: loc.img("weapon", e.weaponId),
  });
  // Composition by descriptors (1.3.8): the game's ranges, and paint-heavy weapons from all your matches.
  const comps = compositions(rows, repo.weaponInfo(), paintHeavy(repo.teamRows({ accountId: f.accountId })), SMALL_SAMPLE);
  return {
    performance: buildPerformance(rows),
    factors,
    // Every weapon: the page pages and sorts them (the worst ones are not always among the most met).
    matchups: { overall: m.overall, enemies: m.enemies.map(weapon), allies: m.allies.map(weapon) },
    comps: {
      ...comps,
      specials: comps.specials.map((s) => ({
        ...s, specialName: loc.name("special", s.specialId, s.specialName), specialImg: loc.img("special", s.specialId),
      })),
    },
    recurring: recurring(rows, 3).slice(0, 30).map((r) => ({ ...r, weapons: r.weapons.map(weapon) })),
    teammates: teammates(rows, 5).slice(0, 30).map((r) => ({ ...r, weapons: r.weapons.map(weapon) })),
    crowns: crownStats(rows),
    decisive: buildDecisive(repo.allMatches(f)),
    lossProfile: lossProfile(repo.allMatches(f)),
    medals: medalSummary(repo.allMatches(f), loc.awardDict()),
    patches: byPatch(repo.allMatches(noPatch), patches),
  };
}

export function labPayload(repo: Repo, f: Filters, loc: Localizer) {
  const rows = repo.selfGearRows(f);
  const lab = buildLab(rows);
  return {
    builds: lab.builds.slice(0, 40).map((b) => ({
      ...b,
      weaponName: loc.name("weapon", b.weaponId, b.weaponName),
      weaponImg: loc.img("weapon", b.weaponId),
      abilities: b.abilities.map((a) => ({ ...a, name: loc.name("power", a.key, a.name), img: loc.img("power", a.key) })),
    })),
    tags: tagLab(rows, repo.journal(f.accountId)),
  };
}

export const goalsOf = (repo: Repo, accountId: string): Goals => {
  try {
    return cleanGoals(JSON.parse(repo.getMeta(`goals:${accountId}`) ?? "{}"));
  } catch {
    return {};
  }
};

export function saveGoals(repo: Repo, accountId: string, raw: unknown): Goals {
  const g = cleanGoals(raw);
  repo.setMeta(`goals:${accountId}`, JSON.stringify(g));
  return g;
}

export function goalsPayload(repo: Repo, accountId: string, now = new Date()) {
  const goals = goalsOf(repo, accountId);
  const ov = buildOverview(repo, { accountId, modes: ["x"] }, now);
  const season = seasonOf(now);
  const range = { from: season.start.toISOString(), to: season.end.toISOString() };
  // The goal in sets (1.3.11): the rule's finished sets, oldest first (the latest are used, so early in a season
  // the end of the last one still counts).
  const sets = xSets(repo.allMatches({ accountId, modes: ["x"] })).sort((a, b) => a.at.localeCompare(b.at));
  const rules = Object.fromEntries(RULES.map((rule) => {
    const current = ov.rules.find((r) => r.rule === rule)?.xp ?? null;
    const goal = goals[rule] ?? null;
    const pts = buildXpSeries(repo, accountId, rule, range).points
      .map((p) => ({ xp: p.xpAfter ?? p.xpBefore }))
      .filter((p): p is { xp: number } => p.xp != null);
    return [rule, {
      goal, current,
      projection: goal == null ? null : projectGoal(pts, current, goal),
      sets: goal == null ? null : setPlan(sets.filter((x) => x.rule === rule), current, goal, now),
    }];
  }));
  return { goals, rules };
}
