import { assertAlmostEquals, assertEquals } from "./_assert.ts";
import { wilson, winRate } from "../app/analyze/stats.ts";

Deno.test("wilson 7/10", () => {
  const r = wilson(7, 10);
  assertAlmostEquals(r.lo, 0.3968, 1e-3);
  assertAlmostEquals(r.hi, 0.8922, 1e-3);
});
Deno.test("wilson n=0", () => assertEquals(wilson(0, 0), { lo: 0, hi: 1 }));
Deno.test("excluded outcomes ignored", () => {
  const r = winRate([{ outcome: "win" }, { outcome: "loss" }, { outcome: "excluded" }, { outcome: "excluded" }]);
  assertEquals([r.wins, r.losses, r.n, r.rate], [1, 1, 2, 0.5]);
});
Deno.test("empty win rate", () => assertEquals(winRate([]).rate, null));
