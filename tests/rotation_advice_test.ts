import { assertEquals } from "./_assert.ts";
import { rotationAdvice } from "../app/analyze/rotation_advice.ts";

// 1.3.11: a rotation is a good slot for you when your win % on its maps, in its rule, beats your usual % in that rule.
Deno.test("rotation advice: good, hard or even against your % in the rule, with enough matches on its maps", () => {
  const rule = { w: 60, l: 40 }; // 60 %
  assertEquals(rotationAdvice([{ w: 8, l: 2 }, { w: 5, l: 3 }], rule), { w: 13, l: 5, n: 18, rate: 13 / 18, ruleRate: 0.6, verdict: "good" });
  assertEquals(rotationAdvice([{ w: 4, l: 6 }, { w: 3, l: 5 }], rule).verdict, "hard");
  assertEquals(rotationAdvice([{ w: 6, l: 4 }, { w: 5, l: 3 }], rule).verdict, "even");
  assertEquals(rotationAdvice([{ w: 3, l: 1 }, { w: 2, l: 0 }], rule).verdict, "few"); // 6 matches on its maps
  assertEquals(rotationAdvice([{ w: 9, l: 1 }, { w: 8, l: 2 }], { w: 8, l: 4 }).verdict, "few"); // 12 in the rule
});
