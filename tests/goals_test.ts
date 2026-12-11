import { assertEquals } from "./_assert.ts";
import { cleanGoals, projectGoal, setPlan } from "../app/analyze/goals.ts";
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

// 1.3.11: the same goal in sets: sets won it takes (what yours earn), sets at your current set win rate, and the
// pace per day to the season end.
Deno.test("set plan: sets won needed, sets at your pace and per day, from this rule's sets", () => {
  const won = (xp: number) => ({ won: true, xp }), lost = (xp: number) => ({ won: false, xp: -xp });
  const sets = [won(20), won(24), won(22), lost(18), lost(20), lost(16), won(22)]; // 4 won (avg 22), 3 lost (avg 18)
  const now = new Date(Date.UTC(2026, 11, 20)); // 71 days to 1 March
  // 100 XP to go: 5 sets won; at 4/7 won, a set is worth 4/7·22 − 3/7·18 ≈ 4.86 → 21 sets, 0.3 a day.
  assertEquals(setPlan(sets, 2400, 2500, now), { gain: 22, loss: 18, winRate: 4 / 7, setsWon: 5, atPace: 21, days: 71, perDay: 0.3 });
  assertEquals(setPlan(sets, 2500, 2500, now), null); // reached
  assertEquals(setPlan(sets.slice(3), 2400, 2500, now), null); // not enough sets won
  // Losing more than winning: no pace, sets won still given.
  const down = [won(10), won(10), won(10), lost(30), lost(30), lost(30), lost(30)];
  assertEquals(setPlan(down, 2400, 2500, now)?.atPace, null);
  assertEquals(setPlan(down, 2400, 2500, now)?.setsWon, 10);
});
