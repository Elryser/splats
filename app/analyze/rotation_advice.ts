// Rotation advice (1.3.11): a slot is a good one for you when your win % on its maps, in its rule, beats your
// usual win % in that rule; a hard one when it falls short. Only with enough matches on its maps and in the rule.
export type Record2 = { w: number; l: number };
export type RotationAdvice = { w: number; l: number; n: number; rate: number | null; ruleRate: number | null; verdict: "good" | "hard" | "even" | "few" };

/** Matches needed on the slot's maps (in its rule), and in the rule overall. */
const MIN_SLOT = 8, MIN_RULE = 20;
/** How far from your usual % a slot must be to count as good or hard. */
const MARGIN = 0.05;

export function rotationAdvice(stages: Record2[], rule: Record2): RotationAdvice {
  const w = stages.reduce((a, s) => a + s.w, 0), l = stages.reduce((a, s) => a + s.l, 0), n = w + l;
  const rn = rule.w + rule.l;
  const rate = n ? w / n : null, ruleRate = rn ? rule.w / rn : null;
  let verdict: RotationAdvice["verdict"] = "few";
  if (n >= MIN_SLOT && rn >= MIN_RULE && rate !== null && ruleRate !== null) {
    verdict = rate >= ruleRate + MARGIN ? "good" : rate <= ruleRate - MARGIN ? "hard" : "even";
  }
  return { w, l, n, rate, ruleRate, verdict };
}
