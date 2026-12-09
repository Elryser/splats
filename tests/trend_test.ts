import { assertEquals } from "./_assert.ts";
import { rollingWinRate } from "../app/analyze/trend.ts";
import { row } from "./fixtures/rows.ts";

const at = (i: number) => new Date(Date.UTC(2026, 11, 1) + i * 3600_000).toISOString();
// 30 X Zones matches: 10 losses then 20 wins; one exempted loss and Anarchy/Turf matches in between.
const rows = [
  ...Array.from({ length: 30 }, (_, i) => row(at(i), i < 10 ? "loss" : "win", { mode: "x", rule: "zones" })),
  row(at(5), "loss", { mode: "x", rule: "zones", outcome: "excluded" }),
  row(at(6), "win", { mode: "anarchy_series", rule: "zones" }),
  row(at(7), "win", { mode: "turf", rule: "turf" }),
  row(at(8), "win", { mode: "x", rule: "tower" }),
];
const now = new Date(Date.UTC(2026, 11, 9));

Deno.test("rolling win %: one point per match from the 20th, over the last 20 decided matches, with its interval", () => {
  const r = rollingWinRate(rows, { group: "x", rule: "zones", window: 20, now });
  assertEquals([r.n, r.need, r.points.length], [30, 0, 11]);
  assertEquals(r.points[0].rate, 10 / 20);
  assertEquals(r.points[10].rate, 1);
  assertEquals(r.points[0].lo < 0.5 && r.points[0].hi > 0.5, true);
  assertEquals(r.season!.rate, 20 / 30, "the season's average for the same mode and rule, as the line to compare with");
});

Deno.test("no curve before the window is full: it says how many matches are missing", () => {
  const r = rollingWinRate(rows, { group: "x", rule: "zones", window: 50, now });
  assertEquals([r.points.length, r.need], [0, 20]);
});

Deno.test("Anarchy, X and Turf never mix; all rules of a mode when none is picked; rules played are listed", () => {
  const x = rollingWinRate(rows, { group: "x", rule: null, window: 20, now });
  assertEquals([x.n, x.rules], [31, ["zones", "tower"]]);
  assertEquals(rollingWinRate(rows, { group: "anarchy", rule: null, window: 20, now }).n, 1);
  assertEquals(rollingWinRate(rows, { group: "turf", rule: null, window: 20, now }).n, 1);
});

Deno.test("a long history is thinned to at most 400 points, keeping the last", () => {
  const many = Array.from({ length: 2000 }, (_, i) => row(at(i), i % 2 ? "win" : "loss", { mode: "x", rule: "zones" }));
  const r = rollingWinRate(many, { group: "x", rule: null, window: 20, now });
  assertEquals(r.points.length <= 400, true);
  assertEquals(r.points[r.points.length - 1].i, 2000);
});
