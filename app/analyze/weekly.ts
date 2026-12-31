// The review of a day, a week or a month (1.3.8; the week's alone before): your record and its change from the
// period before, time played, X Power per rule, best and worst maps, weapons, form, the sessions that went into
// tilt, and for a month its calendar (matches and win % of each day).
import type { MatchRow, Rule } from "../types.ts";
import { buildSessions } from "./sessions.ts";
import { type WinRate, winRate } from "./stats.ts";
import { type Season, seasonOf } from "./seasons.ts";
import { put } from "./group.ts";
import { yearStory } from "./year.ts";

const TILT_STREAK = 3;

/** Monday 00:00 (local time) of the week containing `now`, `offset` weeks back. */
export function weekStart(now: Date, offset = 0): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const back = (d.getDay() + 6) % 7; // days since Monday
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - back - 7 * offset);
}

export type Period = "day" | "week" | "month" | "season" | "year";
export const PERIODS: Period[] = ["day", "week", "month", "season", "year"];

/** The season containing `now`, `offset` seasons back (three months each). */
function seasonBack(now: Date, offset: number): Season {
  const s = seasonOf(now);
  return offset ? seasonOf(new Date(Date.UTC(s.start.getUTCFullYear(), s.start.getUTCMonth() - 3 * offset, 15))) : s;
}

/** Local midnight starting the day, week (Monday) or month (the 1st) containing `now`, `offset` periods back; a season
 * starts when the game starts it (UTC). */
export function periodStart(now: Date, period: Period, offset = 0): Date {
  if (period === "season") return seasonBack(now, offset).start;
  if (period === "week") return weekStart(now, offset);
  if (period === "year") return new Date(now.getFullYear() - offset, 0, 1);
  if (period === "month") return new Date(now.getFullYear(), now.getMonth() - offset, 1);
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
}

/** The local midnight after the period starting at `from`. */
function periodEnd(from: Date, period: Period): Date {
  if (period === "season") return seasonOf(from).end;
  if (period === "week") return new Date(from.getFullYear(), from.getMonth(), from.getDate() + 7);
  if (period === "year") return new Date(from.getFullYear() + 1, 0, 1);
  if (period === "month") return new Date(from.getFullYear(), from.getMonth() + 1, 1);
  return new Date(from.getFullYear(), from.getMonth(), from.getDate() + 1);
}

const localDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** What comes up most in a list (the first one on a tie). */
function most(list: string[]): string | null {
  const n = new Map<string, number>();
  for (const x of list) n.set(x, (n.get(x) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** One cell per day of the month or the season: matches played (exempted losses included), the win % of the decided
 * ones, and the weapon and the rule played most. */
function calendarOf(ms: MatchRow[], from: Date, to: Date) {
  const days = new Map<string, MatchRow[]>();
  for (const r of ms) {
    const k = localDay(new Date(r.playedAt));
    put(days, k, r);
  }
  const out = [];
  for (let d = new Date(from); d < to; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    const key = localDay(d), day = days.get(key) ?? [], wr = winRate(day), weaponId = most(day.map((r) => r.weaponId));
    out.push({
      date: key, n: day.length, wins: wr.wins, losses: wr.losses, rate: wr.rate,
      weaponId, weaponName: day.find((r) => r.weaponId === weaponId)?.weaponName ?? null, rule: most(day.map((r) => r.rule)) as Rule | null,
    });
  }
  return out;
}

type MapLine = { stageId: string; stageName: string; rule: Rule; wr: WinRate };

export function buildWeek(rows: MatchRow[], gapMin: number, now: Date, offset: number, scores: Map<string, number>) {
  return buildPeriod(rows, gapMin, now, "week", offset, scores);
}

export function buildPeriod(rows: MatchRow[], gapMin: number, now: Date, period: Period, offset: number, scores: Map<string, number>) {
  const from = periodStart(now, period, offset), to = periodEnd(from, period);
  const prevFrom = periodStart(now, period, offset + 1);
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
  for (const r of ms.filter((r) => r.outcome !== "excluded")) put(maps, `${r.stageId}|${r.rule}`, r);
  const lines: MapLine[] = [...maps.values()].filter((g) => g.length >= 3)
    .map((g) => ({ stageId: g[0].stageId, stageName: g[0].stageName, rule: g[0].rule, wr: winRate(g) }));
  const byRate = [...lines].sort((a, b) => (b.wr.rate ?? 0) - (a.wr.rate ?? 0) || b.wr.n - a.wr.n);
  const weapons = new Map<string, MatchRow[]>();
  for (const r of ms) put(weapons, r.weaponId, r);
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
    period,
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
    calendar: period === "month" || period === "season" ? calendarOf(ms, from, to) : null,
    year: period === "year" ? yearStory(ms, sessions, rows.reduce<string | null>((a, r) => (a === null || r.playedAt < a ? r.playedAt : a), null)) : null,
    season: period === "season" ? (({ id, name, year }) => ({ id, name, year }))(seasonOf(from)) : null,
  };
}
