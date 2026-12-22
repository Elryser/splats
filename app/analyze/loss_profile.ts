// How you lose (1.3.15), on the ranked rules: knocked out early (before 3 minutes: the opening), knocked out later,
// lost on time by little, or by a lot. By rule and by map, with the rule where one kind stands out.
import type { MatchRow, Rule } from "../types.ts";

export type LossKind = "koFast" | "koLate" | "timeClose" | "timeWide";
export type LossCounts = { n: number } & Record<LossKind, number>;

/** A knockout before this is an opening lost. */
export const KO_FAST_SEC = 180;
/** Lost on time by this count or less: a close one. */
export const CLOSE_GAP = 15;
/** Losses on a rule needed for the headline, and the share its kind must reach. */
const HEADLINE_MIN = 5, HEADLINE_SHARE = 0.4;
const RANKED: Rule[] = ["zones", "tower", "rainmaker", "clams"];
const KINDS: LossKind[] = ["koFast", "koLate", "timeClose", "timeWide"];

export function lossKind(r: MatchRow): LossKind | null {
  if (r.outcome !== "loss" || !RANKED.includes(r.rule)) return null;
  if (r.knockout === "loss") return r.durationSec < KO_FAST_SEC ? "koFast" : "koLate";
  if (r.myScore == null || r.theirScore == null) return null;
  return r.theirScore - r.myScore <= CLOSE_GAP ? "timeClose" : "timeWide";
}

const empty = (): LossCounts => ({ n: 0, koFast: 0, koLate: 0, timeClose: 0, timeWide: 0 });

export function lossProfile(rows: MatchRow[]) {
  const total = empty();
  const koAt: number[] = [];
  const rules = new Map<Rule, LossCounts>();
  const stages = new Map<string, LossCounts & { stageName: string }>();
  for (const r of rows) {
    const k = lossKind(r);
    if (!k) continue;
    if (r.knockout === "loss") koAt.push(r.durationSec);
    for (const c of [total, rules.get(r.rule) ?? rules.set(r.rule, empty()).get(r.rule)!, stages.get(r.stageId) ?? stages.set(r.stageId, { ...empty(), stageName: r.stageName }).get(r.stageId)!]) {
      c.n++;
      c[k]++;
    }
  }
  const byRule = [...rules].map(([rule, c]) => ({ rule, ...c })).sort((a, b) => b.n - a.n);
  let headline: { rule: Rule; kind: LossKind; n: number; of: number } | null = null;
  for (const r of byRule) {
    if (r.n < HEADLINE_MIN) continue;
    const kind = KINDS.reduce((a, b) => (r[b] > r[a] ? b : a));
    const share = r[kind] / r.n;
    if (share < HEADLINE_SHARE) continue;
    if (!headline || share > headline.n / headline.of || (share === headline.n / headline.of && r.n > headline.of)) {
      headline = { rule: r.rule, kind, n: r[kind], of: r.n };
    }
  }
  return {
    total,
    /** When each knockout was taken, in seconds (1.4), and the losses that went to time. */
    koAt: koAt.sort((a, b) => a - b),
    onTime: total.timeClose + total.timeWide,
    byRule,
    byStage: [...stages].map(([stageId, c]) => ({ stageId, ...c })).sort((a, b) => b.n - a.n || b.koFast - a.koFast),
    headline,
  };
}
