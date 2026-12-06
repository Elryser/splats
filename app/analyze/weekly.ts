// The week's review (in the app): your record and its change from the week before, time played, X Power per rule,
// best and worst maps, weapons, form, and the sessions that went into tilt.
import type { MatchRow, Rule } from "../types.ts";
import { buildSessions } from "./sessions.ts";
import { type WinRate, winRate } from "./stats.ts";

const DAY = 86_400_000;
const TILT_STREAK = 3;

/** Monday 00:00 (local time) of the week containing `now`, `offset` weeks back. */
export function weekStart(now: Date, offset = 0): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const back = (d.getDay() + 6) % 7; // days since Monday
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - back - 7 * offset);
}

type MapLine = { stageId: string; stageName: string; rule: Rule; wr: WinRate };

export function buildWeek(rows: MatchRow[], gapMin: number, now: Date, offset: number, scores: Map<string, number>) {
  const from = weekStart(now, offset), to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 7);
  const prevFrom = new Date(from.getFullYear(), from.getMonth(), from.getDate() - 7);
  const inRange = (a: Date, b: Date) => rows.filter((r) => Date.parse(r.playedAt) >= a.getTime() && Date.parse(r.playedAt) < b.getTime());
  const ms = inRange(from, to).sort((a, b) => a.playedAt.localeCompare(b.playedAt));
  const prev = inRange(prevFrom, from);
  const sessions = buildSessions(ms, gapMin, new Date(0));

  const xp = new Map<Rule, { delta: number; now: number }>();
  for (const r of ms.filter((r) => r.mode === "x" && r.xpBefore != null && r.xpAfter != null)) {
    const e = xp.get(r.rule) ?? { delta: 0, now: 0 };
    e.delta = Math.round((e.delta + r.xpAfter! - r.xpBefore!) * 10) / 10;
    e.now = r.xpAfter!;
    xp.set(r.rule, e);
  }
  const maps = new Map<string, MatchRow[]>();
  for (const r of ms.filter((r) => r.outcome !== "excluded")) maps.set(`${r.stageId}|${r.rule}`, [...(maps.get(`${r.stageId}|${r.rule}`) ?? []), r]);
  const lines: MapLine[] = [...maps.values()].filter((g) => g.length >= 3)
    .map((g) => ({ stageId: g[0].stageId, stageName: g[0].stageName, rule: g[0].rule, wr: winRate(g) }));
  const byRate = [...lines].sort((a, b) => (b.wr.rate ?? 0) - (a.wr.rate ?? 0) || b.wr.n - a.wr.n);
  const weapons = new Map<string, MatchRow[]>();
  for (const r of ms) weapons.set(r.weaponId, [...(weapons.get(r.weaponId) ?? []), r]);
  const form = (list: MatchRow[]) => {
    const xs = list.map((r) => scores.get(r.key)).filter((v): v is number => v !== undefined);
    return xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
  };
  const tilts = sessions.filter((s) => {
    let run = 0, worst = 0;
    for (const k of s.keys) {
      const r = ms.find((x) => x.key === k)!;
      run = r.outcome === "loss" ? run + 1 : r.outcome === "win" ? 0 : run;
      worst = Math.max(worst, run);
    }
    return worst >= TILT_STREAK;
  }).length;
  return {
    from: from.toISOString(),
    to: new Date(to.getTime() - 1).toISOString(),
    wr: winRate(ms),
    prev: { wr: winRate(prev), form: form(prev) },
    sessions: sessions.length,
    minutes: sessions.reduce((a, s) => a + s.minutes, 0),
    days: new Set(ms.map((r) => new Date(r.playedAt).toDateString())).size,
    xp: [...xp].map(([rule, e]) => ({ rule, ...e })),
    seriesPower: (() => {
      const sp = ms.filter((r) => r.seriesPower != null);
      return sp.length ? { first: sp[0].seriesPower!, last: sp[sp.length - 1].seriesPower!, weaponName: sp[sp.length - 1].weaponName, weaponId: sp[sp.length - 1].weaponId } : null;
    })(),
    maps: { best: byRate.filter((m) => (m.wr.rate ?? 0) >= 0.5).slice(0, 3), worst: byRate.filter((m) => (m.wr.rate ?? 1) < 0.5).reverse().slice(0, 3) },
    weapons: [...weapons.values()].map((g) => ({ weaponId: g[0].weaponId, weaponName: g[0].weaponName, n: g.length, wr: winRate(g) }))
      .sort((a, b) => b.n - a.n).slice(0, 5),
    form: form(ms),
    tilts,
  };
}
