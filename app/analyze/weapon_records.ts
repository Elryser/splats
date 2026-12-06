// "Tes armes": SplatNet's per-weapon records (since the start of the game) side by side with what SPLATS
// measured on the matches it tracked. SplatNet gives wins but never losses, so the win % is SPLATS' own.
import type { Repo } from "../db/repo.ts";
import type { Localizer } from "../lexicon/localize.ts";
import type { RawWeaponRecord } from "../collect/records.ts";
import type { MatchRow, Mode, Rule } from "../types.ts";
import { type WinRate, winRate } from "./stats.ts";
import { buildPerformance } from "./performance.ts";
import { seasonOf } from "./seasons.ts";
import { sameWeaponBenchmark } from "./benchmark.ts";

const img = (key: string | null | undefined) => (key ? `/img/${key}` : null);
const MIN_STAGE_MATCHES = 3;

export type WeaponRow = Omit<RawWeaponRecord, "img" | "subImg" | "specialImg"> & {
  img: string | null;
  subImg: string | null;
  specialImg: string | null;
  /** false: a weapon seen in tracked matches that SplatNet's records do not list (records not fetched yet). */
  fromSplatnet: boolean;
  /** Where the Series Weapon Power comes from: SplatNet's weapon page, or the Series matches SPLATS kept. */
  powerFrom: "splatnet" | "matches" | null;
  tracked: { matches: number; wr: WinRate };
};

export function storedWeaponRecords(repo: Repo, accountId: string): { at: string | null; records: RawWeaponRecord[] } {
  try {
    const v = JSON.parse(repo.getMeta(`weaponRecords:${accountId}`) ?? "null");
    if (v && Array.isArray(v.records)) return { at: typeof v.at === "string" ? v.at : null, records: v.records };
  } catch { /* corrupt: treat as missing */ }
  return { at: null, records: [] };
}

/**
 * Series Weapon Power read from the Series matches of the current season (it resets each season since 10.0):
 * the value after the latest match, and the best one. Used when SplatNet's weapon page gives none.
 */
export function seriesPowerSeen(rows: MatchRow[], now: Date): Map<string, { now: number; max: number }> {
  const season = seasonOf(now);
  const out = new Map<string, { now: number; max: number }>();
  const sorted = rows.filter((r) => r.seriesPower !== null && Date.parse(r.playedAt) >= season.start.getTime())
    .sort((a, b) => a.playedAt.localeCompare(b.playedAt));
  for (const r of sorted) {
    const p = r.seriesPower!;
    const prev = out.get(r.weaponId);
    out.set(r.weaponId, { now: p, max: Math.max(prev?.max ?? p, p) });
  }
  return out;
}

function trackedByWeapon(rows: MatchRow[]): Map<string, MatchRow[]> {
  const m = new Map<string, MatchRow[]>();
  for (const r of rows) m.set(r.weaponId, [...(m.get(r.weaponId) ?? []), r]);
  return m;
}

export function weaponRows(repo: Repo, accountId: string, loc: Localizer, now = new Date()) {
  const { at, records } = storedWeaponRecords(repo, accountId);
  const all = repo.allMatches({ accountId });
  const tracked = trackedByWeapon(all);
  const seen = seriesPowerSeen(all, now);
  const rows: WeaponRow[] = records.map((r) => ({
    ...r,
    powerFrom: r.powerNow !== null || r.powerMax !== null ? "splatnet" : null,
    name: loc.name("weapon", r.id, r.name),
    img: img(r.img) ?? loc.img("weapon", r.id),
    subImg: img(r.subImg),
    specialImg: img(r.specialImg),
    fromSplatnet: true,
    tracked: { matches: tracked.get(r.id)?.length ?? 0, wr: winRate(tracked.get(r.id) ?? []) },
  }));
  const known = new Set(records.map((r) => r.id));
  for (const [id, ms] of tracked) {
    if (known.has(id)) continue;
    rows.push({
      id, name: loc.name("weapon", id, ms[0].weaponName), img: loc.img("weapon", id),
      category: null, categoryId: null, subName: null, subImg: null, specialName: null, specialImg: null,
      level: 0, expToLevelUp: null, win: 0, paint: 0, vibes: null, lastUsed: ms.at(-1)?.playedAt ?? null,
      powerNow: null, powerMax: null, fromSplatnet: false, powerFrom: null,
      tracked: { matches: ms.length, wr: winRate(ms) },
    });
  }
  for (const r of rows) {
    const p = seen.get(r.id);
    if (!p || r.powerFrom === "splatnet") continue;
    r.powerNow = p.now;
    r.powerMax = p.max;
    r.powerFrom = "matches";
  }
  rows.sort((a, b) => b.paint - a.paint || b.tracked.matches - a.tracked.matches);
  const cats = new Map<number, string>();
  for (const r of rows) if (r.category && r.categoryId !== null && !cats.has(r.categoryId)) cats.set(r.categoryId, r.category);
  return {
    at,
    records: rows,
    categories: [...cats].sort((a, b) => a[0] - b[0]).map(([id, name]) => ({ id, name })),
  };
}

/** One weapon: SplatNet's record plus win %, per-minute stats, rules, modes and stages from tracked matches. */
export function weaponDetail(repo: Repo, accountId: string, loc: Localizer, weaponId: string) {
  const { records } = storedWeaponRecords(repo, accountId);
  const rec = records.find((r) => r.id === weaponId) ?? null;
  const ms = repo.allMatches({ accountId, weaponId });
  if (!rec && !ms.length) return null;
  const perf = buildPerformance(repo.teamRows({ accountId, weaponId }).filter((r) => r.isSelf));
  const group = <K extends string>(key: (m: MatchRow) => K) => {
    const g = new Map<K, MatchRow[]>();
    for (const m of ms) g.set(key(m), [...(g.get(key(m)) ?? []), m]);
    return g;
  };
  const byRule = [...group((m) => m.rule)].map(([rule, xs]) => ({ rule: rule as Rule, wr: winRate(xs) }))
    .sort((a, b) => b.wr.n - a.wr.n);
  const byMode = [...group((m) => m.mode)].map(([mode, xs]) => ({ mode: mode as Mode, wr: winRate(xs) }))
    .sort((a, b) => b.wr.n - a.wr.n);
  const stages = [...group((m) => m.stageId)]
    .map(([id, xs]) => ({ id, name: loc.name("stage", id, xs[0].stageName), img: loc.img("stage", id), wr: winRate(xs) }))
    .filter((s) => s.wr.n >= MIN_STAGE_MATCHES)
    .sort((a, b) => (b.wr.rate ?? 0) - (a.wr.rate ?? 0) || b.wr.n - a.wr.n);
  return {
    id: weaponId,
    /** You against the other players of your lobbies with this weapon (idea 1, 1.2). */
    benchmark: sameWeaponBenchmark(repo.teamRows({ accountId }), weaponId),
    /** Series Weapon Power from this season's Series matches, when SplatNet's weapon page gives none. */
    seen: rec?.powerNow != null || rec?.powerMax != null ? null : seriesPowerSeen(ms, new Date()).get(weaponId) ?? null,
    name: loc.name("weapon", weaponId, rec?.name ?? ms[0]?.weaponName ?? ""),
    img: img(rec?.img) ?? loc.img("weapon", weaponId),
    record: rec ? { ...rec, img: img(rec.img), subImg: img(rec.subImg), specialImg: img(rec.specialImg) } : null,
    tracked: {
      matches: ms.length,
      wr: winRate(ms),
      perf,
      lastPlayed: ms.at(-1)?.playedAt ?? null,
      byRule,
      byMode,
      best: stages.slice(0, 3),
      worst: stages.length > 3 ? stages.slice(-3).reverse() : [],
      minStageMatches: MIN_STAGE_MATCHES,
    },
  };
}
