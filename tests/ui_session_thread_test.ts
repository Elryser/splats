import { assertEquals } from "./_assert.ts";
import { counted, thread } from "../app/ui/js/session_thread.js";

const T0 = Date.parse("2026-12-14T20:00:00Z");
/** min: minutes after the start; each match lasts 5 minutes. */
const m = (min: number, outcome: string, rule = "zones", mode = "x") =>
  ({ key: `k${min}`, playedAt: new Date(T0 + min * 60_000).toISOString(), durationSec: 300, outcome, rule, mode, stageName: "S" });

Deno.test("the thread runs wins minus losses, oldest first whatever the order given", () => {
  const th = thread([m(21, "loss"), m(0, "win"), m(7, "win"), m(14, "loss"), m(28, "excluded")]);
  assertEquals(th.points.map((p) => p.balance), [1, 2, 1, 0, 0]);
  assertEquals([th.hi, th.lo], [2, 0]);
  assertEquals(th.points.every((p, i) => i === 0 || p.x > th.points[i - 1].x), true);
  assertEquals(th.points[0].x > 0 && th.points[4].x < 1, true);
});

Deno.test("a break of 10 minutes or more takes its own room, with its length", () => {
  const th = thread([m(0, "win"), m(7, "loss"), m(30, "win")]);
  assertEquals(th.pauses.map((p) => [p.after, p.min]), [[1, 18]]);
  const gap = th.points[2].x - th.points[1].x, step = th.points[1].x - th.points[0].x;
  assertEquals(gap > step * 1.5, true);
  assertEquals(thread([m(0, "win"), m(12, "loss")]).pauses, [], "7 minutes between two matches is the lobby");
});

Deno.test("matches in a row on one rule make one segment", () => {
  const th = thread([m(0, "win"), m(7, "loss"), m(14, "win", "tower"), m(21, "win", "zones", "anarchy_open"), m(28, "win", "zones")]);
  assertEquals(th.segments.map((s) => [s.rule, s.mode, s.from, s.to]), [["zones", "x", 0, 1], ["tower", "x", 2, 2], ["zones", "anarchy_open", 3, 3], ["zones", "x", 4, 4]]);
});

Deno.test("the longest run of three losses or more is named, and so is the longest run of wins", () => {
  const th = thread(["win", "loss", "loss", "loss", "win", "win", "win", "win"].map((o, i) => m(i * 7, o)));
  assertEquals(th.runs, [{ kind: "loss", from: 1, to: 3, n: 3 }, { kind: "win", from: 4, to: 7, n: 4 }]);
  assertEquals(thread([m(0, "loss"), m(7, "loss")]).runs, []);
});

Deno.test("what counted: before and after the longest break when both sides have matches", () => {
  const ms = [m(0, "win"), m(7, "loss"), m(14, "loss"), m(21, "loss"), ...[45, 52, 59, 66].map((x) => m(x, "win"))];
  assertEquals(counted(thread(ms)), { kind: "pause", min: 19, before: { w: 1, l: 3 }, after: { w: 4, l: 0 } });
});

Deno.test("what counted: else the rule that brought or cost the most, else nothing", () => {
  const even = ["win", "loss", "win", "loss", "win", "loss"].map((o, i) => m(i * 7, o));
  assertEquals(counted(thread(even)), null);
  const ms = [...["win", "loss", "win", "loss"].map((o, i) => m(i * 7, o)), ...["loss", "loss", "loss", "win"].map((o, i) => m(28 + i * 7, o, "clams"))];
  assertEquals(counted(thread(ms)), { kind: "rule", rule: "clams", w: 1, l: 3 });
  assertEquals(counted(thread([m(0, "win"), m(7, "win")])), null, "two matches say nothing");
});
