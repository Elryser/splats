// The year in one look (1.9.9): what the review of a year adds to the others', and what its picture to share says.
import type { MatchRow, Rule } from "../types.ts";
import type { Session } from "./sessions.ts";
import { type WinRate, winRate } from "./stats.ts";
import { put } from "./group.ts";

/** Matches on a map before its win % says something. */
const MAP_MIN = 10;

export type YearStory = {
  /** January first; `n` counts every match, the rest the decided ones. */
  months: { n: number; wins: number; losses: number }[];
  matches: number;
  kills: number;
  paint: number;
  /** Wins in a row, whatever the mode; what decides nothing does not break it. */
  streak: number;
  session: { id: string; start: string; wins: number; losses: number } | null;
  map: { stageId: string; stageName: string; wr: WinRate } | null;
  xp: { rule: Rule; value: number } | null;
  /** The first match SPLATS knows, when it came during that year: the year is not whole. */
  since: string | null;
};

/** `ms`: the matches of the year, oldest first; `first`: the oldest match SPLATS has. */
export function yearStory(ms: MatchRow[], sessions: Session[], first: string | null): YearStory {
  const months = Array.from({ length: 12 }, () => ({ n: 0, wins: 0, losses: 0 })), maps = new Map<string, MatchRow[]>();
  let kills = 0, paint = 0, run = 0, streak = 0, xp: YearStory["xp"] = null;
  for (const r of ms) {
    const m = months[new Date(r.playedAt).getMonth()];
    m.n++;
    kills += r.kills ?? 0, paint += r.paint;
    if (r.outcome === "win") m.wins++, streak = Math.max(streak, ++run);
    else if (r.outcome === "loss") m.losses++, run = 0;
    if (r.outcome !== "excluded") put(maps, r.stageId, r);
    if (r.mode === "x" && r.xpAfter != null && r.xpAfter > (xp?.value ?? 0)) xp = { rule: r.rule, value: r.xpAfter };
  }
  const session = [...sessions].sort((a, b) => (b.wins - b.losses) - (a.wins - a.losses) || b.wins - a.wins)[0];
  const best = [...maps.values()].map((g) => ({ stageId: g[0].stageId, stageName: g[0].stageName, wr: winRate(g) }))
    .filter((m) => m.wr.wins + m.wr.losses >= MAP_MIN).sort((a, b) => (b.wr.rate ?? 0) - (a.wr.rate ?? 0) || b.wr.n - a.wr.n)[0];
  return {
    months, matches: ms.length, kills, paint, streak, map: best ?? null, xp,
    session: session && session.wins > session.losses ? { id: session.id, start: session.start, wins: session.wins, losses: session.losses } : null,
    since: first && ms.length && ms[0].playedAt === first ? first : null,
  };
}
