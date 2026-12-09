// Form: per-minute stats of each match against the player's own usual with the same weapon on the same rule,
// so a bad run shows up even when the team carries the wins. Objective play is not measured (SplatNet gives no
// objective stats). 50 = usual; each 15 points = one standard deviation of the player's own matches.
import type { MatchRow } from "../types.ts";

/** Matches needed with a weapon (on a rule, or in all) before its matches are scored; also a rule's offset. */
export const FORM_MIN_BASE = 15;
/** Under this, a match counts as played below the usual level. */
export const FORM_LOW = 40;
const MIN_SEC = 60;

type Rates = { ka: number; deaths: number; specials: number; paint: number };

function rates(r: MatchRow): Rates | null {
  if (r.outcome === "excluded" || r.durationSec < MIN_SEC || r.kills == null || r.deaths == null) return null;
  const min = r.durationSec / 60;
  return {
    ka: (r.kills + (r.assists ?? 0)) / min,
    deaths: r.deaths / min,
    specials: (r.specials ?? 0) / min,
    paint: r.paint / min,
  };
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
function sd(xs: number[], m: number) {
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / Math.max(1, xs.length - 1));
}

/** Standardizes each stat within the group, then the weighted sum itself: KA and deaths count double. */
function scoreGroup(group: { key: string; r: Rates }[], out: Map<string, number>) {
  const stats: (keyof Rates)[] = ["ka", "deaths", "specials", "paint"];
  const weight: Record<keyof Rates, number> = { ka: 1, deaths: -1, specials: 0.5, paint: 0.5 };
  const norm = new Map<keyof Rates, { m: number; s: number }>();
  for (const k of stats) {
    const xs = group.map((g) => g.r[k]);
    const m = mean(xs);
    norm.set(k, { m, s: Math.max(sd(xs, m), Math.abs(m) * 0.05, 1e-6) });
  }
  const raw = group.map((g) => stats.reduce((a, k) => a + weight[k] * (g.r[k] - norm.get(k)!.m) / norm.get(k)!.s, 0));
  const m = mean(raw), s = Math.max(sd(raw, m), 1e-6);
  group.forEach((g, i) => out.set(g.key, Math.round(Math.min(100, Math.max(0, 50 + 15 * (raw[i] - m) / s)))));
}

type Item = { key: string; weapon: string; rule: string; r: Rates };
const ZERO: Rates = { ka: 0, deaths: 0, specials: 0, paint: 0 };
const minus = (a: Rates, b: Rates): Rates => ({ ka: a.ka - b.ka, deaths: a.deaths - b.deaths, specials: a.specials - b.specials, paint: a.paint - b.paint });
function meanRates(xs: Rates[]): Rates {
  return { ka: mean(xs.map((x) => x.ka)), deaths: mean(xs.map((x) => x.deaths)), specials: mean(xs.map((x) => x.specials)), paint: mean(xs.map((x) => x.paint)) };
}
function groupBy<T>(xs: T[], key: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const x of xs) m.set(key(x), [...(m.get(key(x)) ?? []), x]);
  return m;
}

/**
 * Each rule's offset on every stat, all weapons together: how far your matches on that rule sit from each
 * weapon's usual level (Tower may cost a few deaths, Turf War brings paint). Weapon levels and rule offsets are
 * estimated together, a few rounds, so a weapon played mostly on one rule does not skew it. A rule with fewer
 * than FORM_MIN_BASE matches keeps an offset of 0. Only weapons with FORM_MIN_BASE matches take part.
 */
function ruleOffsets(items: Item[]): Map<string, Rates> {
  const pool = [...groupBy(items, (x) => x.weapon).values()].filter((g) => g.length >= FORM_MIN_BASE).flat();
  const rules = [...groupBy(pool, (x) => x.rule)].filter(([, g]) => g.length >= FORM_MIN_BASE);
  const off = new Map<string, Rates>();
  const offOf = (rule: string) => off.get(rule) ?? ZERO;
  for (let round = 0; round < 6; round++) {
    const level = new Map([...groupBy(pool, (x) => x.weapon)].map(([w, g]) => [w, meanRates(g.map((x) => minus(x.r, offOf(x.rule))))]));
    for (const [rule, g] of rules) off.set(rule, meanRates(g.map((x) => minus(x.r, level.get(x.weapon)!))));
  }
  return off;
}

/**
 * Score of every match that can be judged. From FORM_MIN_BASE matches with the weapon on the rule, the reference
 * is those matches. Under that, the weapon's matches on every rule, each moved by its rule's offset: the weapon's
 * average plus the rule's offset. A weapon with fewer than FORM_MIN_BASE matches in all is not scored.
 */
export function formScores(rows: MatchRow[]): Map<string, number> {
  const out = new Map<string, number>();
  const items: Item[] = [];
  for (const row of rows) {
    const r = rates(row);
    if (r) items.push({ key: row.key, weapon: row.weaponId, rule: row.rule, r });
  }
  const off = ruleOffsets(items);
  const leftover = new Map<string, Item[]>();
  for (const [wr, g] of groupBy(items, (x) => `${x.weapon}|${x.rule}`)) {
    if (g.length >= FORM_MIN_BASE) scoreGroup(g, out);
    else leftover.set(wr.split("|")[0], [...(leftover.get(wr.split("|")[0]) ?? []), ...g]);
  }
  const byWeapon = groupBy(items, (x) => x.weapon);
  for (const [w, g] of leftover) {
    const all = byWeapon.get(w)!;
    if (all.length < FORM_MIN_BASE) continue;
    const tmp = new Map<string, number>();
    scoreGroup(all.map((x) => ({ key: x.key, r: minus(x.r, off.get(x.rule) ?? ZERO) })), tmp);
    for (const x of g) out.set(x.key, tmp.get(x.key)!);
  }
  return out;
}

/** Latest scored matches in a row under FORM_LOW (unscored matches are skipped), oldest first input. */
export function formStreak(rows: MatchRow[], scores: Map<string, number>): number {
  let n = 0;
  for (let i = rows.length - 1; i >= 0; i--) {
    const s = scores.get(rows[i].key);
    if (s === undefined) continue;
    if (s >= FORM_LOW) break;
    n++;
  }
  return n;
}

export type LuckOrLevel = {
  /** Average form over the scored matches, or null. */
  avg: number | null;
  losses: number;
  /** Losses played at least at the usual level. */
  goodLosses: number;
  /** Wins played under FORM_LOW: carried by the team. */
  carriedWins: number;
  /** "luck": most losses were played at your level; "level": most were under it; null under 3 scored losses. */
  verdict: "luck" | "level" | "mixed" | null;
};

export function luckOrLevel(rows: MatchRow[], scores: Map<string, number>): LuckOrLevel {
  const scored = rows.filter((r) => scores.has(r.key));
  const lost = scored.filter((r) => r.outcome === "loss");
  const goodLosses = lost.filter((r) => scores.get(r.key)! >= 50).length;
  const carriedWins = scored.filter((r) => r.outcome === "win" && scores.get(r.key)! < FORM_LOW).length;
  const avg = scored.length ? Math.round(mean(scored.map((r) => scores.get(r.key)!))) : null;
  let verdict: LuckOrLevel["verdict"] = null;
  if (lost.length >= 3) {
    const share = goodLosses / lost.length;
    verdict = share >= 0.6 ? "luck" : share <= 0.3 ? "level" : "mixed";
  }
  return { avg, losses: lost.length, goodLosses, carriedWins, verdict };
}

export type FormStat = keyof Rates;
const STATS: FormStat[] = ["ka", "deaths", "specials", "paint"];
/** "At your usual level" leaves this much room under the usual average. */
const HELD_TOLERANCE = 0.97;

/**
 * During a dip (`recent`), the stat that stayed at least at the usual level with the same weapon (usual = the
 * other matches with it), the furthest above it; null when none held or the weapons have too few matches.
 */
export function heldStat(all: MatchRow[], recent: MatchRow[]): FormStat | null {
  const recentKeys = new Set(recent.map((r) => r.key));
  const base = new Map<string, Rates[]>();
  for (const r of all) {
    if (recentKeys.has(r.key)) continue;
    const x = rates(r);
    if (x) base.set(r.weaponId, [...(base.get(r.weaponId) ?? []), x]);
  }
  const ratios: Record<FormStat, number[]> = { ka: [], deaths: [], specials: [], paint: [] };
  for (const r of recent) {
    const x = rates(r), b = base.get(r.weaponId);
    if (!x || !b || b.length < FORM_MIN_BASE) continue;
    for (const k of STATS) {
      const m = mean(b.map((v) => v[k]));
      if (m <= 0) continue;
      ratios[k].push(k === "deaths" ? m / Math.max(x[k], m * 0.1) : x[k] / m);
    }
  }
  let best: FormStat | null = null, bestV = HELD_TOLERANCE;
  for (const k of STATS) {
    if (!ratios[k].length) continue;
    const v = mean(ratios[k]);
    if (v >= bestV) [best, bestV] = [k, v];
  }
  return best;
}
