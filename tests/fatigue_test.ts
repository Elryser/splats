import { assertEquals } from "./_assert.ts";
import { buildFatigue } from "../app/analyze/fatigue.ts";
import { row } from "./fixtures/rows.ts";

const short = [
  row("2026-12-03T20:00:00Z", "win"),
  row("2026-12-03T20:06:00Z", "loss"),
  row("2026-12-03T20:12:00Z", "loss"),
];

Deno.test("fatigue buckets by match index", () => {
  const f = buildFatigue(short, 20);
  assertEquals(f.byIndex.map((b) => [b.label, b.wr.n, b.small]), [["1", 1, true], ["2", 1, true], ["3", 1, true]]);
});

Deno.test("after-losses buckets count the streak before the match", () => {
  const f = buildFatigue(short, 20);
  assertEquals(f.afterLosses.map((b) => [b.label, b.wr.wins, b.wr.losses]), [["0", 1, 1], ["1", 0, 1]]);
});

Deno.test("ideal length is hidden without enough matches", () => {
  const f = buildFatigue(short, 20);
  assertEquals([f.idealLength, f.enough], [null, false]);
});

Deno.test("ideal length stops before the drop", () => {
  const rows = [];
  for (let d = 1; d <= 12; d++) {
    for (let i = 0; i < 5; i++) {
      const at = new Date(Date.UTC(2026, 10, d, 18, i * 6)).toISOString();
      rows.push(row(at, i < 3 ? "win" : "loss"));
    }
  }
  const f = buildFatigue(rows, 20);
  assertEquals([f.idealLength, f.enough], [3, true]);
  assertEquals(f.byRest.map((b) => b.label), ["0"]); // one session a day: no full day off
});

Deno.test("each bucket carries the average form of its scored matches", () => {
  const f = buildFatigue(short, 20, new Map([[short[0].key, 60], [short[1].key, 40]]));
  assertEquals(f.byIndex.map((b) => b.form), [60, 40, null]);
});

Deno.test("warm-up: the first 2 matches of each session against the rest, with a verdict once there are enough", () => {
  const rows = [];
  for (let d = 1; d <= 12; d++) {
    for (let i = 0; i < 5; i++) {
      const at = new Date(Date.UTC(2026, 10, d, 18, i * 6)).toISOString();
      rows.push(row(at, i < 2 ? (i === 0 && d % 3 === 0 ? "win" : "loss") : "win"));
    }
  }
  const f = buildFatigue(rows, 20);
  assertEquals([f.warmup!.first.n, f.warmup!.rest.n], [24, 36]);
  assertEquals(f.warmup!.first.wins, 4);
  assertEquals(f.warmup!.rest.rate, 1);
  assertEquals(buildFatigue(short, 20).warmup, null, "too few sessions");
});

Deno.test("best hours: hours clearly above your average, with enough matches, best first", () => {
  const rows = [];
  for (let d = 1; d <= 12; d++) {
    rows.push(row(new Date(Date.UTC(2026, 10, d, 20, 0)).toISOString(), "win"));
    rows.push(row(new Date(Date.UTC(2026, 10, d, 9, 0)).toISOString(), d % 2 ? "loss" : "win"));
    rows.push(row(new Date(Date.UTC(2026, 10, d, 14, 0)).toISOString(), "loss"));
  }
  const f = buildFatigue(rows, 20);
  const h20 = String(new Date(Date.UTC(2026, 10, 1, 20, 0)).getHours());
  assertEquals(f.bestHours, [h20]);
});
