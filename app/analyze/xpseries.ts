import type { Repo } from "../db/repo.ts";
import type { Rule } from "../types.ts";

export type XpSeries = {
  rule: Rule;
  points: { key: string; playedAt: string; xpBefore: number | null; xpAfter: number | null }[];
  mmr: { key: string; playedAt: string; value: number }[];
};

export function buildXpSeries(repo: Repo, accountId: string, rule: Rule, range?: { from?: string; to?: string }): XpSeries {
  const inRange = (at: string) => (!range?.from || at >= range.from) && (!range?.to || at < range.to);
  return {
    rule,
    points: repo.xMatchesByRule(accountId, rule).filter((p) => inRange(p.playedAt)),
    mmr: repo.mmrPoints(accountId, rule).map(({ key, playedAt, value }) => ({ key, playedAt, value })),
  };
}
