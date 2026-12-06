import { assertEquals } from "./_assert.ts";
import { goalAt, goalProgress, goalSuggestion, readGoal } from "../app/analyze/session_goal.ts";
import { row } from "./fixtures/rows.ts";

const H = [
  { stat: "deaths" as const, target: 4, from: "2026-12-01T00:00:00Z" },
  { stat: null, target: null, from: "2026-12-03T00:00:00Z" },
  { stat: "paint" as const, target: 650, from: "2026-12-05T00:00:00Z" },
];

Deno.test("the goal of a session is the one set before it started", () => {
  assertEquals(goalAt(H, "2026-11-30T20:00:00Z"), null);
  assertEquals(goalAt(H, "2026-12-02T20:00:00Z")?.stat, "deaths");
  assertEquals(goalAt(H, "2026-12-04T20:00:00Z"), null); // cleared
  assertEquals(goalAt(H, "2026-12-06T20:00:00Z")?.target, 650);
});

Deno.test("progress per 3 minutes; deaths must stay under, the rest go over", () => {
  const rows = [
    row("2026-12-06T20:00:00Z", "win", { kills: 5, assists: 1, deaths: 3, specials: 2, paint: 1000, durationSec: 300 }),
    row("2026-12-06T20:06:00Z", "loss", { kills: 2, assists: 1, deaths: 5, specials: 1, paint: 800, durationSec: 300 }),
  ];
  // 8 deaths over 10 min = 2.4 per 3 min
  assertEquals(goalProgress({ stat: "deaths", target: 3, from: "" }, rows), { stat: "deaths", target: 3, value: 2.4, n: 2, met: true });
  assertEquals(goalProgress({ stat: "deaths", target: 2, from: "" }, rows).met, false);
  assertEquals(goalProgress({ stat: "paint", target: 500, from: "" }, rows).value, 540);
  assertEquals(goalProgress({ stat: "ka", target: 3, from: "" }, []), { stat: "ka", target: 3, value: null, n: 0, met: null });
});

Deno.test("suggested targets: your recent average, 10 % better", () => {
  const rows = Array.from({ length: 10 }, (_, i) =>
    row(`2026-12-0${1 + (i % 5)}T20:0${i % 10}:00Z`, "win", { kills: 4, assists: 1, deaths: 4, specials: 2, paint: 1000, durationSec: 180 }));
  const s = goalSuggestion(rows);
  assertEquals([s.deaths.avg, s.deaths.target], [4, 3.6]);
  assertEquals([s.ka.avg, s.ka.target], [5, 5.5]);
  assertEquals([s.paint.avg, s.paint.target], [1000, 1100]);
});

Deno.test("a goal sent by the page is checked", () => {
  assertEquals(readGoal({ stat: "deaths", target: "3,5" }, "2026-12-06T00:00:00Z"), { stat: "deaths", target: 3.5, from: "2026-12-06T00:00:00Z" });
  assertEquals(readGoal({ stat: null }, "x"), { stat: null, target: null, from: "x" });
  assertEquals(readGoal({ stat: "nope", target: 3 }, "x"), undefined);
  assertEquals(readGoal({ stat: "ka", target: -1 }, "x"), undefined);
});
