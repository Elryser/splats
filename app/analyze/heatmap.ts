import type { Repo } from "../db/repo.ts";
import type { Filters, MatchRow, Rule } from "../types.ts";
import { type WinRate, winRate } from "./stats.ts";
import { SMALL_SAMPLE } from "../config.ts";

export type Heatmap = {
  rules: Rule[];
  rows: { stageId: string; stageName: string; cells: { rule: Rule; wr: WinRate; low: boolean }[] }[];
};

const ORDER: Rule[] = ["zones", "tower", "rainmaker", "clams", "turf", "tricolor", "other"];

export function buildHeatmap(repo: Repo, f: Filters): Heatmap {
  return heatmapOf(repo.allMatches(f));
}

/** The grid of the given matches. */
export function heatmapOf(ms: MatchRow[]): Heatmap {
  const rules = ORDER.filter((r) => ms.some((m) => m.rule === r));
  const stages = new Map<string, string>();
  for (const m of ms) stages.set(m.stageId, m.stageName);
  const rows = [...stages].map(([stageId, stageName]) => ({
    stageId,
    stageName,
    cells: rules.map((rule) => {
      const wr = winRate(ms.filter((m) => m.stageId === stageId && m.rule === rule));
      return { rule, wr, low: wr.n < SMALL_SAMPLE };
    }),
  }));
  const total = (r: (typeof rows)[number]) => r.cells.reduce((a, c) => a + c.wr.n, 0);
  rows.sort((a, b) => total(b) - total(a) || a.stageName.localeCompare(b.stageName));
  return { rules, rows };
}
