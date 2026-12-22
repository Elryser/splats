// Marks in time (1.5): "new sensitivity", "wireless"... The player writes them by hand, a name and a day; SPLATS
// guesses none. Each one cuts the win % in two: the stretch before it and the one after, up to the next marks.
import type { MatchRow } from "../types.ts";
import { winRate } from "./stats.ts";

export type Mark = { id: string; name: string; at: string };

/** How far back the stretch before the first mark goes. */
export const BACK_DAYS = 90;
export const MAX_MARKS = 40;
const WINDOW = 20, MAX_POINTS = 300, DAY = 86_400_000;

export const marksKey = (acc: string) => `marks:${acc}`;

const validDay = (s: unknown): s is string => {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T12:00:00`);
  return !isNaN(d.getTime()) && dayOf(d) === s;
};
/** The PC's own day, as the player writes it. */
export const dayOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const startOf = (day: string) => new Date(`${day}T00:00:00`).getTime();

/** A name and a day that has come, or null. */
export function cleanMark(raw: Record<string, unknown>, now: Date): Omit<Mark, "id"> | null {
  const name = typeof raw.name === "string" ? raw.name.replace(/\s+/g, " ").trim().slice(0, 40) : "";
  return name && validDay(raw.at) && raw.at <= dayOf(now) ? { name, at: raw.at } : null;
}

export function readMarks(raw: string | null): Mark[] {
  try {
    const v = JSON.parse(raw ?? "[]");
    return Array.isArray(v) ? v.filter((m) => typeof m?.id === "string" && typeof m.name === "string" && validDay(m.at)).sort((a, b) => a.at.localeCompare(b.at)) : [];
  } catch {
    return [];
  }
}

/** The win % of each stretch between the marks, and a rolling curve over time to draw them on. */
export function markPeriods(rows: MatchRow[], marks: Mark[], now: Date) {
  if (!marks.length) return { from: null, to: now.toISOString(), n: 0, periods: [], marks: [], points: [] };
  const list = [...marks].sort((a, b) => a.at.localeCompare(b.at));
  const days = [...new Set(list.map((m) => m.at))].map((at) => ({ at, t: startOf(at) }));
  const from = days[0].t - BACK_DAYS * DAY;
  const ms = rows.filter((r) => (r.outcome === "win" || r.outcome === "loss") && Date.parse(r.playedAt) >= from).sort((a, b) => a.playedAt.localeCompare(b.playedAt));
  const cuts = [from, ...days.map((d) => d.t), Infinity];
  const periods = cuts.slice(0, -1).map((a, i) => ({
    from: new Date(a).toISOString(), to: cuts[i + 1] === Infinity ? null : new Date(cuts[i + 1]).toISOString(),
    names: i ? list.filter((m) => m.at === days[i - 1].at).map((m) => m.name) : [],
    wr: winRate(ms.filter((r) => Date.parse(r.playedAt) >= a && Date.parse(r.playedAt) < cuts[i + 1])),
  }));
  let points = [];
  for (let i = WINDOW - 1; i < ms.length; i++) points.push({ at: ms[i].playedAt, rate: winRate(ms.slice(i - WINDOW + 1, i + 1)).rate! });
  if (points.length > MAX_POINTS) {
    const step = Math.ceil(points.length / MAX_POINTS);
    points = points.filter((_, k) => (points.length - 1 - k) % step === 0);
  }
  return {
    from: ms[0]?.playedAt ?? new Date(from).toISOString(),
    to: now.toISOString(),
    n: ms.length,
    window: WINDOW,
    periods,
    marks: list.map((m) => {
      const i = days.findIndex((d) => d.at === m.at);
      return { ...m, t: new Date(days[i].t).toISOString(), before: periods[i].wr, after: periods[i + 1].wr };
    }),
    points,
  };
}
