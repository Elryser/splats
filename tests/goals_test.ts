import { assertEquals } from "./_assert.ts";
import { cleanGoals, projectGoal } from "../app/analyze/goals.ts";
import { byPatch, cleanPatches, patchRange } from "../app/analyze/patches.ts";
import { parseFilters } from "../app/server/server.ts";

Deno.test("goal projection uses the recent slope", () => {
  const pts = [...Array(10).fill(2000), ...Array.from({ length: 30 }, (_, i) => 2005 + i * 5)].map((xp) => ({ xp }));
  const p = projectGoal(pts, 2150, 2200);
  assertEquals([p.reached, p.perMatch, p.matches], [false, 5, 10]);
  assertEquals(projectGoal(pts, 2250, 2200), { reached: true, perMatch: 5, matches: 0 });
});

Deno.test("no projection when xp is falling", () => {
  const pts = Array.from({ length: 20 }, (_, i) => ({ xp: 2300 - i * 3 }));
  assertEquals(projectGoal(pts, 2243, 2400), { reached: false, perMatch: -3, matches: null });
  assertEquals(projectGoal([{ xp: 2000 }], 2000, 2400).matches, null); // one point: no slope
  assertEquals(cleanGoals({ zones: "2500", tower: 99999, clams: "x", foo: 2000 }), { zones: 2500 });
});

Deno.test("patch filter cuts at the next patch", () => {
  const patches = cleanPatches([{ version: "12.1.0", date: "2027-01-20" }, { version: "12.0.0", date: "2026-11-17" }, { version: "bad", date: "x" }]);
  assertEquals(patches.map((p) => p.version), ["12.0.0", "12.1.0"]);
  assertEquals(patchRange(patches, "12.0.0"), { from: "2026-11-17T00:00:00.000Z", to: "2027-01-20T00:00:00.000Z" });
  assertEquals(patchRange(patches, "12.1.0"), { from: "2027-01-20T00:00:00.000Z" });
  assertEquals(patchRange(patches, "9.9.9"), null);
  const f = parseFilters(new URL("http://x/?patch=12.0.0&from=2026-12-01T00:00:00Z"), "a", patches);
  assertEquals([f.from, f.to], ["2026-12-01T00:00:00.000Z", "2027-01-20T00:00:00.000Z"]);
  const rows = [
    { playedAt: "2026-11-10T10:00:00Z", outcome: "win" as const },
    { playedAt: "2026-12-01T10:00:00Z", outcome: "loss" as const },
    { playedAt: "2027-02-01T10:00:00Z", outcome: "win" as const },
  ];
  assertEquals(byPatch(rows, patches).map((b) => [b.version, b.wr.n]), [[null, 1], ["12.0.0", 1], ["12.1.0", 1]]);
});

Deno.test("a reached goal gives one alert per rule and target", async () => {
  const { goalAlerts } = await import("../app/coach/goal_alerts.ts");
  const rules = { zones: { goal: 2400, current: 2410.5 }, tower: { goal: 2400, current: 2300 }, clams: { goal: null, current: 2500 } };
  const a = goalAlerts(rules, "fr-FR");
  assertEquals(a.map((x) => x.key), ["goal:zones:2400"]);
  assertEquals(a[0].title, "Objectif atteint : 2400 en Défense de zone");
});
