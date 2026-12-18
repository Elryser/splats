import { assertEquals } from "./_assert.ts";
import { type GoalEntry, goalProgress, goalsAt, goalSuggestion, MAX_GOALS, pushGoals, readGoals } from "../app/analyze/session_goal.ts";
import { row } from "./fixtures/rows.ts";

// Before 1.3.26 a goal was one stat, per 3 minutes; since, up to 3 stats per match.
const H: GoalEntry[] = [
  { stat: "deaths", target: 4, from: "2026-12-01T00:00:00Z" },
  { stat: null, target: null, from: "2026-12-03T00:00:00Z" },
  { stat: "paint", target: 650, from: "2026-12-05T00:00:00Z" },
  { goals: [{ stat: "deaths", target: 4, unit: "match" }, { stat: "specials", target: 3, unit: "match" }], from: "2026-12-10T00:00:00Z" },
  { goals: [], from: "2026-12-12T00:00:00Z" },
];

Deno.test("the goals of a session are those set before it started, old single goals kept per 3 minutes", () => {
  assertEquals(goalsAt(H, "2026-11-30T20:00:00Z"), []);
  assertEquals(goalsAt(H, "2026-12-02T20:00:00Z"), [{ stat: "deaths", target: 4, unit: "per3", from: "2026-12-01T00:00:00Z" }]);
  assertEquals(goalsAt(H, "2026-12-04T20:00:00Z"), [], "cleared");
  assertEquals(goalsAt(H, "2026-12-06T20:00:00Z")[0].target, 650);
  assertEquals(goalsAt(H, "2026-12-11T20:00:00Z").map((g) => [g.stat, g.target, g.unit]), [["deaths", 4, "match"], ["specials", 3, "match"]]);
  assertEquals(goalsAt(H, "2026-12-13T20:00:00Z"), [], "all removed");
});

const rows = [
  row("2026-12-06T20:00:00Z", "win", { kills: 5, assists: 1, deaths: 3, specials: 2, paint: 1000, durationSec: 300 }),
  row("2026-12-06T20:06:00Z", "loss", { kills: 2, assists: 1, deaths: 5, specials: 1, paint: 800, durationSec: 300 }),
];

Deno.test("progress per match: what you can count while playing; deaths stay under, the rest go over", () => {
  // 8 deaths over 2 matches = 4 per match
  assertEquals(goalProgress({ stat: "deaths", target: 4, unit: "match", from: "" }, rows),
    { stat: "deaths", target: 4, unit: "match", value: 4, n: 2, met: true });
  assertEquals(goalProgress({ stat: "deaths", target: 3.5, unit: "match", from: "" }, rows).met, false);
  assertEquals(goalProgress({ stat: "paint", target: 500, unit: "match", from: "" }, rows).value, 900);
  assertEquals(goalProgress({ stat: "ka", target: 4, unit: "match", from: "" }, rows).value, 4.5);
  assertEquals(goalProgress({ stat: "ka", target: 3, unit: "match", from: "" }, []),
    { stat: "ka", target: 3, unit: "match", value: null, n: 0, met: null });
});

Deno.test("an old goal keeps its 3-minute count, so an old session's report does not change", () => {
  // 8 deaths over 10 min = 2.4 per 3 min
  assertEquals(goalProgress({ stat: "deaths", target: 3, unit: "per3", from: "" }, rows).value, 2.4);
});

Deno.test("suggested targets: your average per match on your last matches, 10 % better", () => {
  const recent = Array.from({ length: 10 }, (_, i) =>
    row(`2026-12-0${1 + (i % 5)}T20:0${i % 10}:00Z`, "win", { kills: 4, assists: 1, deaths: 4, specials: 2, paint: 1000, durationSec: 300 }));
  const s = goalSuggestion(recent);
  assertEquals([s.deaths.avg, s.deaths.target], [4, 3.6]);
  assertEquals([s.ka.avg, s.ka.target], [5, 5.5]);
  assertEquals([s.paint.avg, s.paint.target], [1000, 1100]);
});

Deno.test("the goals sent by the page are checked: 3 at most, one per stat, positive targets", () => {
  const now = "2026-12-18T21:00:00Z";
  assertEquals(MAX_GOALS, 3);
  assertEquals(readGoals({ goals: [{ stat: "deaths", target: "3,5" }, { stat: "paint", target: 640.4 }] }, now),
    { goals: [{ stat: "deaths", target: 3.5, unit: "match" }, { stat: "paint", target: 640, unit: "match" }], from: now });
  assertEquals(readGoals({ goals: [] }, now), { goals: [], from: now }, "no goal at all");
  const four = ["deaths", "ka", "specials", "paint"].map((stat) => ({ stat, target: 3 }));
  assertEquals(readGoals({ goals: four }, now), undefined, "4 goals");
  assertEquals(readGoals({ goals: [{ stat: "ka", target: 3 }, { stat: "ka", target: 4 }] }, now), undefined, "the same stat twice");
  assertEquals(readGoals({ goals: [{ stat: "nope", target: 3 }] }, now), undefined);
  assertEquals(readGoals({ goals: [{ stat: "ka", target: -1 }] }, now), undefined);
  assertEquals(readGoals({ stat: "ka", target: 3 }, now), undefined, "no list");
});

Deno.test("saving again before any new match replaces the last entry, so editing keeps the history short", () => {
  const e = (from: string, target: number): GoalEntry => ({ goals: [{ stat: "deaths", target, unit: "match" }], from });
  const hist = [e("2026-12-10T00:00:00Z", 4)];
  // A match was played after the last entry: the new one is added, the old stays for that session.
  assertEquals(pushGoals(hist, e("2026-12-12T00:00:00Z", 3), "2026-12-11T20:00:00Z").length, 2);
  // No match since: replaced.
  assertEquals(pushGoals(hist, e("2026-12-12T00:00:00Z", 3), "2026-12-09T20:00:00Z"), [e("2026-12-12T00:00:00Z", 3)]);
  assertEquals(pushGoals([], e("2026-12-12T00:00:00Z", 3), null), [e("2026-12-12T00:00:00Z", 3)]);
});
