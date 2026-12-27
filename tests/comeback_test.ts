import { assertEquals } from "./_assert.ts";
import { row } from "./fixtures/rows.ts";
import { away, bestStart, settling, since } from "../app/analyze/comeback.ts";
import type { MatchRow } from "../app/types.ts";
import type { RotationSlot } from "../app/schedules/schedules.ts";

const H = 3600_000, D = 24 * H, T0 = Date.UTC(2026, 9, 1, 18);
/** `n` matches from `at`, ten minutes apart; `won` says which. */
const evening = (at: number, n: number, won: (i: number) => boolean, extra: Partial<MatchRow> = {}) => Array.from({ length: n }, (_, i) => row(new Date(at + i * 600_000).toISOString(), won(i) ? "win" : "loss", extra));
const daily = (days: number, from = T0, every = 1) => Array.from({ length: days }, (_, d) => evening(from + d * every * D, 6, (i) => i % 2 === 0)).flat();
const after = (rows: MatchRow[], days: number) => new Date(Date.parse(rows.at(-1)!.playedAt) + days * D);

Deno.test("away: five days for someone who plays every day, three times the usual wait for the others", () => {
  const every = daily(20), weekly = daily(12, T0, 7);
  assertEquals([away(every, after(every, 4)), away(every, after(every, 9))?.days], [null, 9]);
  assertEquals([away(weekly, after(weekly, 14)), away(weekly, after(weekly, 23))?.days], [null, 23]);
  assertEquals(away(daily(3), after(daily(3), 30)), null, "a handful of matches: nothing to come back to");
  assertEquals(away([], new Date()), null);
});

/** Ten evenings at 60 %, a week off, then a first evening: `first` of its first five, 3 of 5 next, and so on, four times. */
const breaks = (first: number, times = 4) => {
  const rows: MatchRow[] = [];
  let at = T0;
  for (let k = 0; k < times; k++) {
    for (let d = 0; d < 10; d++, at += D) rows.push(...evening(at, 10, (i) => i % 5 < 3));
    at += 8 * D;
    rows.push(...evening(at, 15, (i) => (i < 5 ? i < first : i % 5 < 3)));
    at += D;
  }
  return rows;
};

Deno.test("settling: how the first matches after a break went, five by five, next to the level before it", () => {
  const s = settling(breaks(1))!;
  assertEquals([s.breaks, Math.round(s.level * 100), s.blocks.map((b) => [b.from, b.to, b.n, Math.round(b.rate * 100)])], [4, 60, [[1, 5, 20, 20], [6, 10, 20, 60], [11, 15, 20, 60]]]);
  assertEquals(s.after, 5, "back at the level after five matches");
  assertEquals(settling(breaks(3))!.after, 0, "at once");
  assertEquals(settling(breaks(1, 2)), null, "two breaks say nothing");
  assertEquals(settling(daily(60)), null, "no break");
});

const slot = (mode: RotationSlot["mode"], rule: RotationSlot["rule"], h: number, stages = ["A", "B"]): RotationSlot => ({
  mode, rule, start: new Date(T0 + h * H).toISOString(), end: new Date(T0 + (h + 2) * H).toISOString(), stages: stages.map((id) => ({ id, name: id, img: null })), event: null, variant: null,
});

Deno.test("where to start: Open in the rule one wins, at an hour one plays, not the series that costs points", () => {
  const now = new Date(T0), rows = [...evening(T0 - 9 * D, 30, (i) => i % 3 > 0, { rule: "zones", mode: "x", stageId: "A" }), ...evening(T0 - 8 * D, 30, (i) => i % 3 === 0, { rule: "tower", mode: "anarchy_series", stageId: "A" })];
  const slots = [slot("anarchy_open", "tower", 0), slot("anarchy_open", "zones", 2), slot("anarchy_series", "zones", 0), slot("anarchy_open", "zones", 30)];
  const hours = new Set(rows.map((r) => new Date(r.playedAt).getHours()));
  assertEquals(hours.has(new Date(T0 + 2 * H).getHours()), true);
  const s = bestStart(rows, slots, now)!;
  assertEquals([s.mode, s.rule, s.start, s.wins + s.losses, s.on], ["anarchy_open", "zones", slots[1].start, 30, "maps"]);
  assertEquals(bestStart(rows, [slot("anarchy_open", "clams", 0)], now), null, "a rule never played: no advice");
  // Someone who only plays Turf War is not sent to Anarchy.
  const turf = evening(T0 - 9 * D, 40, (i) => i % 2 === 0, { rule: "turf", mode: "turf", stageId: "A" });
  assertEquals(bestStart(turf, [slot("anarchy_open", "zones", 0), slot("turf", "turf", 0)], now)?.mode, "turf");
});

Deno.test("meanwhile: the patches, the season and the 500th's power that changed since the last match", () => {
  const last = "2026-11-10T20:00:00Z", now = new Date("2026-12-04T10:00:00Z");
  const patches = [{ version: "11.0.0", date: "2026-09-01" }, { version: "12.0.0", date: "2026-11-17" }];
  const snaps = [{ date: "2026-11-09", power: 2400 }, { date: "2026-11-30", power: 2455 }, { date: "2026-12-02", power: 2100 }, { date: "2026-12-04", power: 2138.4 }];
  assertEquals(since(last, now, { patches, top500: { rule: "zones", snaps }, rising: ["W1", "W2"] }), [
    { kind: "patch", version: "12.0.0", date: "2026-11-17" }, { kind: "season", id: "2026-chill" }, { kind: "rising", weapons: ["W1", "W2"] },
  ], "a new season starts the list of the 500 over: its power is not compared");
  assertEquals(since("2026-12-02T20:00:00Z", now, { patches, top500: { rule: "zones", snaps }, rising: [] }), [{ kind: "top500", rule: "zones", delta: 38 }]);
  assertEquals(since("2026-12-04T08:00:00Z", now, { patches, top500: null, rising: [] }), []);
});
