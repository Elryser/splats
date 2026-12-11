// Sessions: runs of matches separated by less than the session gap (spec §8, 20 minutes by default).
import type { MatchRow, Rule } from "../types.ts";
import { anarchyPointsOf } from "./rank_points.ts";

export type Session = {
  /** Timestamp of the first match ("yyyymmddThhmmss"), stable while the matches do not change. */
  id: string;
  start: string;
  /** Last match start + its duration. */
  end: string;
  keys: string[];
  wins: number;
  losses: number;
  /** +n wins or −n losses in a row at the end of the session. */
  streak: number;
  /** XP won or lost per rule (X matches with a known before and after). */
  xp: Partial<Record<Rule, number>>;
  /** Net Anarchy points (1.3.11): null without Anarchy matches; `complete` false when one lacked its points. */
  anarchyPoints: { net: number; complete: boolean } | null;
  minutes: number;
  /** The newest session while its last match ended less than the gap ago. */
  current: boolean;
};

const endOf = (r: MatchRow) => Date.parse(r.playedAt) + r.durationSec * 1000;

function summarize(ms: MatchRow[], current: boolean): Session {
  let wins = 0, losses = 0, streak = 0;
  const xp: Partial<Record<Rule, number>> = {};
  for (const m of ms) {
    if (m.outcome === "win") {
      wins++;
      streak = streak > 0 ? streak + 1 : 1;
    } else if (m.outcome === "loss") {
      losses++;
      streak = streak < 0 ? streak - 1 : -1;
    }
    if (m.xpBefore != null && m.xpAfter != null) {
      xp[m.rule] = Math.round(((xp[m.rule] ?? 0) + m.xpAfter - m.xpBefore) * 10) / 10;
    }
  }
  const start = ms[0].playedAt;
  const end = new Date(endOf(ms[ms.length - 1])).toISOString();
  return {
    id: ms[0].key.split("_")[0],
    start,
    end,
    keys: ms.map((m) => m.key),
    wins,
    losses,
    streak,
    xp,
    anarchyPoints: anarchyPointsOf(ms),
    minutes: Math.round((Date.parse(end) - Date.parse(start)) / 60000),
    current,
  };
}

/** Newest session first. */
export function buildSessions(rows: MatchRow[], gapMin: number, now: Date): Session[] {
  const sorted = [...rows].sort((a, b) => a.playedAt.localeCompare(b.playedAt));
  const groups: MatchRow[][] = [];
  for (const r of sorted) {
    const last = groups.at(-1);
    if (last && Date.parse(r.playedAt) - endOf(last[last.length - 1]) < gapMin * 60000) last.push(r);
    else groups.push([r]);
  }
  const gapMs = gapMin * 60000;
  return groups.reverse().map((g, i) => summarize(g, i === 0 && now.getTime() - endOf(g[g.length - 1]) < gapMs));
}
