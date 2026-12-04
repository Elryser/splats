// Fatigue and tilt: win % by match number in the session, after losses in a row, by hour, by weekday,
// and by days off before the session (spec §4.2 screen 3). Every bucket carries n and the Wilson interval.
import type { MatchRow } from "../types.ts";
import { buildSessions } from "./sessions.ts";
import { type WinRate, winRate } from "./stats.ts";
import { SMALL_SAMPLE } from "../config.ts";

export type Bucket = { label: string; wr: WinRate; small: boolean };
export type Fatigue = {
  byIndex: Bucket[];
  afterLosses: Bucket[];
  byHour: Bucket[];
  byWeekday: Bucket[];
  byRest: Bucket[];
  overall: WinRate;
  /** Matches per session after which the win % drops; null when unknown. */
  idealLength: number | null;
  /** At least three match numbers have enough matches to judge. */
  enough: boolean;
};

const MARGIN = 0.05;

function buckets(groups: Map<string, MatchRow[]>, order: string[]): Bucket[] {
  return order.filter((l) => groups.has(l)).map((label) => {
    const wr = winRate(groups.get(label)!);
    return { label, wr, small: wr.n < SMALL_SAMPLE };
  });
}

function push(m: Map<string, MatchRow[]>, k: string, r: MatchRow) {
  m.set(k, [...(m.get(k) ?? []), r]);
}

export function buildFatigue(rows: MatchRow[], gapMin: number): Fatigue {
  const sessions = buildSessions(rows, gapMin, new Date(0)).reverse(); // oldest first
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const idx = new Map<string, MatchRow[]>(), after = new Map<string, MatchRow[]>();
  const hour = new Map<string, MatchRow[]>(), day = new Map<string, MatchRow[]>(), rest = new Map<string, MatchRow[]>();
  let prevEnd: number | null = null;
  for (const s of sessions) {
    const ms = s.keys.map((k) => byKey.get(k)!);
    let restLabel: string | null = null;
    if (prevEnd != null) {
      const days = Math.floor((Date.parse(s.start) - prevEnd) / 86_400_000);
      restLabel = days <= 0 ? "0" : days === 1 ? "1" : days <= 3 ? "2-3" : "4+";
    }
    let lossesBefore = 0;
    ms.forEach((m, i) => {
      push(idx, i + 1 > 10 ? "10+" : String(i + 1), m);
      push(after, lossesBefore >= 3 ? "3+" : String(lossesBefore), m);
      const d = new Date(m.playedAt);
      push(hour, String(d.getHours()), m);
      push(day, String(d.getDay()), m);
      if (restLabel) push(rest, restLabel, m);
      if (m.outcome === "loss") lossesBefore++;
      else if (m.outcome === "win") lossesBefore = 0;
    });
    prevEnd = Date.parse(s.end);
  }
  const overall = winRate(rows);
  const byIndex = buckets(idx, [...Array.from({ length: 10 }, (_, i) => String(i + 1)), "10+"]);
  const judged = byIndex.filter((b) => b.label !== "10+" && b.wr.n >= SMALL_SAMPLE);
  const enough = judged.length >= 3;
  let idealLength: number | null = null;
  if (enough && overall.rate != null) {
    const drop = judged.findIndex((b) => (b.wr.rate ?? 0) < overall.rate! - MARGIN);
    if (drop > 0) idealLength = Number(judged[drop - 1].label);
  }
  return {
    byIndex,
    afterLosses: buckets(after, ["0", "1", "2", "3+"]),
    byHour: buckets(hour, Array.from({ length: 24 }, (_, h) => String(h))),
    byWeekday: buckets(day, ["1", "2", "3", "4", "5", "6", "0"]),
    byRest: buckets(rest, ["0", "1", "2-3", "4+"]),
    overall,
    idealLength,
    enough,
  };
}
