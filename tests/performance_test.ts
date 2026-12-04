import { assertEquals } from "./_assert.ts";
import { buildPerformance } from "../app/analyze/performance.ts";
import { match } from "./fixtures/team.ts";

Deno.test("per-minute stats skip matches under a minute", () => {
  const rows = [...match("win", { kills: 10 }), ...match("loss", { kills: 50 }, { durationSec: 30 })];
  const p = buildPerformance(rows);
  assertEquals(p.n, 1);
  assertEquals(p.perMin!.kills, 2); // 10 kills in 5 minutes
});

Deno.test("team share divides by the team's sum", () => {
  const p = buildPerformance(match("win", { kills: 8, deaths: 2, paint: 1600 }));
  assertEquals(p.share!.kills, 8 / (8 + 15)); // three allies with 5 kills each
  assertEquals(p.share!.deaths, 2 / (2 + 15));
  assertEquals(p.share!.paint, 1600 / (1600 + 3000));
});
