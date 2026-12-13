import { assertEquals } from "./_assert.ts";
import { buildFatigue, pauseGain } from "../app/analyze/fatigue.ts";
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

/** 12 evening sessions, each with these outcomes in order. */
function sessionsOf(pattern: ("win" | "loss")[]) {
  const rows: ReturnType<typeof row>[] = [];
  for (let d = 1; d <= 12; d++) {
    pattern.forEach((o, i) => rows.push(row(new Date(Date.UTC(2026, 10, d, 18, i * 6)).toISOString(), o)));
  }
  return rows;
}

Deno.test("ideal length: a cold start does not hide the drop that comes later", () => {
  // Lost first match, then four wins, then two losses: the session should stop after 5.
  const f = buildFatigue(sessionsOf(["loss", "win", "win", "win", "win", "loss", "loss"]), 20);
  assertEquals([f.idealLength, f.enough], [5, true]);
});

Deno.test("ideal length: one bad match number in the middle is no drop when the rest of the session holds", () => {
  const f = buildFatigue(sessionsOf(["win", "win", "win", "loss", "win", "win", "win", "win"]), 20);
  assertEquals([f.idealLength, f.enough], [null, true]);
});

Deno.test("ideal length comes with the level once warmed up and the win % after it", () => {
  const f = buildFatigue(sessionsOf(["loss", "win", "win", "win", "win", "loss", "loss"]), 20);
  assertEquals(f.ideal, { length: 5, level: 0.6, after: 0 });
  assertEquals(buildFatigue(sessionsOf(["win", "win", "win", "loss", "win", "win", "win", "win"]), 20).ideal, null);
});

Deno.test("warm-up verdict: cold when you lose more and play worse, unlucky when you lose more but play as well", () => {
  const rows = sessionsOf(["loss", "loss", "win", "win", "win"]);
  const formOf = (first: number, rest: number) =>
    new Map(rows.map((r, i) => [r.key, i % 5 < 2 ? first : rest]));
  assertEquals(buildFatigue(rows, 20).warmup!.verdict, "cold", "no form: the win % decides");
  assertEquals(buildFatigue(rows, 20, formOf(44, 50)).warmup!.verdict, "cold");
  assertEquals(buildFatigue(rows, 20, formOf(52, 50)).warmup!.verdict, "unlucky");
  assertEquals(buildFatigue(sessionsOf(["win", "win", "win", "loss", "win"]), 20).warmup!.verdict, "fine");
});

// 1.3.15: after a loss, the next match of the session when you requeue at once or after a break of 5 minutes or more.
Deno.test("after a loss: requeuing at once against a break of 5 minutes or more", () => {
  const rows = [
    row("2026-12-03T20:00:00Z", "loss"), // 5 min long: ends 20:05
    row("2026-12-03T20:06:00Z", "loss"), // 1 min after a loss: at once
    row("2026-12-03T20:20:00Z", "win"), // 9 min after a loss: a break
    row("2026-12-03T20:26:00Z", "loss"), // after a win: not counted
    row("2026-12-03T20:32:00Z", "win"), // 1 min after a loss: at once
  ];
  const f = buildFatigue(rows, 20);
  assertEquals(f.afterLossPause.map((b) => [b.label, b.wr.wins, b.wr.losses]), [["direct", 1, 1], ["pause", 1, 0]]);
  assertEquals(pauseGain(f), null); // too few matches to say
});

Deno.test("the gain of a break is given once both sides have enough matches and the break helps", () => {
  const rows = [];
  for (let d = 1; d <= 20; d++) {
    const day = (h: number, m: number) => new Date(Date.UTC(2026, 10, d, h, m)).toISOString();
    rows.push(row(day(18, 0), "loss"), row(day(18, 6), d % 3 ? "loss" : "win")); // at once: wins 1 in 3
    rows.push(row(day(20, 0), "loss"), row(day(20, 15), d % 3 ? "win" : "loss")); // after 10 min: wins 2 in 3
  }
  const g = pauseGain(buildFatigue(rows, 20));
  assertEquals(g != null && g.pause > g.direct && g.nDirect >= 10 && g.nPause >= 10, true);
});
