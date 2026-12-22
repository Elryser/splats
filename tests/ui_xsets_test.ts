import { assertEquals } from "./_assert.ts";
import { gauge, setCurve } from "../app/ui/js/xsets.js";

Deno.test("a rule's gauge fills from the season's start to the goal", () => {
  assertEquals(gauge({ start: 1970, now: 2051.6, peak: 2060, goal: 2100 }), { from: 1970, to: 2100, kind: "goal", fill: 0.628, reached: false });
  assertEquals(gauge({ start: 1970, now: 2110, peak: 2110, goal: 2100 })!.reached, true);
  assertEquals(gauge({ start: 1970, now: 2110, peak: 2110, goal: 2100 })!.fill, 1);
});

Deno.test("without a goal it fills up to the season's peak; under the start it is empty, not negative", () => {
  assertEquals(gauge({ start: 1900, now: 1950, peak: 2000, goal: null }), { from: 1900, to: 2000, kind: "peak", fill: 0.5, reached: false });
  assertEquals(gauge({ start: 2000, now: 1950, peak: 2010, goal: 2100 })!.fill, 0);
  assertEquals(gauge({ start: null, now: null, peak: null, goal: 2100 }), null);
  assertEquals(gauge({ start: 1900, now: 1900, peak: 1900, goal: null })!.fill, 1, "at its peak from the start");
});

const set = (after: number, won: boolean | null = true, before = 1900) => ({ before, after, won, at: "2026-12-10T10:00:00Z", placement: false });
Deno.test("the curve has the start then one point per finished set, and its peak", () => {
  const c = setCurve([set(1920, true, 1900), set(1960), set(1940, false), set(1941, null)], null)!;
  assertEquals(c.values, [1900, 1920, 1960, 1940]);
  assertEquals(c.points.map((p: { set: { after: number } }) => p.set.after), [1920, 1960, 1940]);
  assertEquals(c.peak, 1);
  assertEquals([c.lo <= 1900, c.hi >= 1960], [true, true]);
});

Deno.test("the goal is on the scale when it is near, else it is only named", () => {
  assertEquals(setCurve([set(1920), set(1960)], 2000)!.goalShown, true);
  assertEquals(setCurve([set(1920), set(1960)], 2600)!.goalShown, false);
  assertEquals(setCurve([set(1920)], 2000), null, "one set is not a curve");
});
