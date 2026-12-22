import { assertEquals } from "./_assert.ts";
import { buildPeriod, buildWeek, periodStart, weekStart } from "../app/analyze/weekly.ts";
import { row } from "./fixtures/rows.ts";

const cell = ({ date, n, wins, losses, rate }: { date: string; n: number; wins: number; losses: number; rate: number | null }) => ({ date, n, wins, losses, rate });

Deno.test("weeks start on Monday at midnight, local time", () => {
  const s = weekStart(new Date(2026, 11, 6, 15, 0), 0); // Sunday 6 December 2026
  assertEquals([s.getFullYear(), s.getMonth(), s.getDate(), s.getDay(), s.getHours(), s.getMinutes()], [2026, 10, 30, 1, 0, 0]);
  assertEquals(weekStart(new Date(2026, 11, 7, 9, 0), 0).getDate(), 7, "a Monday starts its own week");
  assertEquals(weekStart(new Date(2026, 11, 7, 9, 0), 1).getDate(), 30, "the week before starts Monday 30 November");
});

Deno.test("the week's review: record, X Power per rule, maps, weapons and tilt, against the week before", () => {
  const at = (month: number, day: number, h: number, m = 0) => new Date(2026, month, day, h, m).toISOString();
  const rows = [
    // the week before (Mon 23 – Sun 29 November): 1 win, 1 loss
    row(at(10, 24, 20), "win"), row(at(10, 24, 20, 6), "loss"),
    // this week (Mon 30 November – Sun 6 December)
    row(at(10, 30, 20, 0), "win", { mode: "x", rule: "zones", xpBefore: 2000, xpAfter: 2020, stageId: "A", stageName: "Alpha" }),
    row(at(10, 30, 20, 6), "win", { mode: "x", rule: "zones", xpBefore: 2020, xpAfter: 2030, stageId: "A", stageName: "Alpha" }),
    row(at(10, 30, 20, 12), "win", { stageId: "A", stageName: "Alpha" }),
    row(at(11, 2, 21, 0), "loss", { stageId: "B", stageName: "Beta" }),
    row(at(11, 2, 21, 6), "loss", { stageId: "B", stageName: "Beta" }),
    row(at(11, 2, 21, 12), "loss", { stageId: "B", stageName: "Beta" }),
  ];
  const w = buildWeek(rows, 20, new Date(2026, 11, 6, 12, 0), 0, new Map());
  assertEquals([w.wr.wins, w.wr.losses, w.prev.wr.wins, w.prev.wr.losses], [3, 3, 1, 1]);
  assertEquals(w.sessions, 2);
  assertEquals(w.xp, [{ rule: "zones", delta: 30, now: 2030 }]);
  assertEquals(w.maps.best.map((m) => m.stageId), ["A"]);
  assertEquals(w.maps.worst.map((m) => m.stageId), ["B"]);
  assertEquals(w.tilts, 1, "one session ended on 3 losses in a row");
  assertEquals(w.weapons[0].n, 6);
  assertEquals(buildWeek(rows, 20, new Date(2026, 11, 6, 12, 0), 1, new Map()).wr.n, 2, "offset 1: the week before");
});

Deno.test("a review per day, week or month: each starts at local midnight, the month on its 1st", () => {
  const now = new Date(2026, 11, 9, 22, 0); // Wednesday 9 December 2026
  const d = (x: Date) => [x.getFullYear(), x.getMonth(), x.getDate(), x.getHours()];
  assertEquals(d(periodStart(now, "day", 0)), [2026, 11, 9, 0]);
  assertEquals(d(periodStart(now, "day", 9)), [2026, 10, 30, 0]);
  assertEquals(d(periodStart(now, "week", 0)), [2026, 11, 7, 0]);
  assertEquals(d(periodStart(now, "month", 0)), [2026, 11, 1, 0]);
  assertEquals(d(periodStart(now, "month", 12)), [2025, 11, 1, 0]);
});

Deno.test("the day's and the month's reviews compare with the day and the month before; the month has a calendar", () => {
  const at = (month: number, day: number, h: number, m = 0) => new Date(2026, month, day, h, m).toISOString();
  const rows = [
    row(at(10, 30, 20), "win"), row(at(10, 30, 20, 6), "loss"), row(at(10, 30, 20, 12), "loss"), // November
    row(at(11, 8, 20), "win"), // yesterday
    row(at(11, 9, 20), "win"), row(at(11, 9, 20, 6), "win"), row(at(11, 9, 20, 12), "loss"), // today
    row(at(11, 9, 20, 18), "loss", { outcome: "excluded" }), // an exempted loss counts for neither side
  ];
  const now = new Date(2026, 11, 9, 22, 0);
  const day = buildPeriod(rows, 20, now, "day", 0, new Map());
  assertEquals([day.period, day.wr.wins, day.wr.losses, day.prev.wr.wins, day.prev.wr.losses, day.calendar], ["day", 2, 1, 1, 0, null]);
  const month = buildPeriod(rows, 20, now, "month", 0, new Map());
  assertEquals([month.wr.wins, month.wr.losses, month.prev.wr.wins, month.prev.wr.losses], [3, 1, 1, 2]);
  assertEquals(month.calendar!.length, 31);
  assertEquals(cell(month.calendar![8]), { date: "2026-12-09", n: 4, wins: 2, losses: 1, rate: 2 / 3 });
  assertEquals(cell(month.calendar![0]), { date: "2026-12-01", n: 0, wins: 0, losses: 0, rate: null });
  assertEquals(buildWeek(rows, 20, now, 0, new Map()).period, "week");
});

Deno.test("a season's review (1.4): its three months, the season before to compare with, one entry per day with what you played most", () => {
  const now = new Date(2026, 11, 22, 12, 0); // Chill Season 2026, from December 1
  const at = (y: number, month: number, day: number, h: number, m = 0) => new Date(y, month, day, h, m).toISOString();
  const rows = [
    row(at(2026, 9, 10, 20), "win"), row(at(2026, 9, 10, 21), "win"), // Drizzle Season
    row(at(2026, 11, 2, 20), "win", { weaponId: "G", weaponName: ".52 Gal", rule: "clams" }),
    row(at(2026, 11, 2, 20, 10), "win", { weaponId: "G", weaponName: ".52 Gal", rule: "clams" }),
    row(at(2026, 11, 2, 20, 20), "loss", { weaponId: "S", weaponName: "Splattershot", rule: "zones" }),
  ];
  const s = buildPeriod(rows, 20, now, "season", 0, new Map());
  assertEquals([s.wr.wins, s.wr.losses, s.prev.wr.n, s.season], [2, 1, 2, { id: "2026-chill", name: "Chill", year: 2026 }]);
  assertEquals(s.calendar!.length >= 90, true);
  const day = s.calendar!.find((d) => d.date === "2026-12-02")!;
  assertEquals([day.n, day.wins, day.losses, day.weaponName, day.rule], [3, 2, 1, ".52 Gal", "clams"]);
  assertEquals(s.calendar!.find((d) => d.date === "2026-12-03")!.weaponName, null);
  const before = buildPeriod(rows, 20, now, "season", 1, new Map());
  assertEquals([before.wr.n, before.season!.id], [2, "2026-drizzle"]);
  assertEquals(buildPeriod(rows, 20, now, "month", 0, new Map()).season, null);
});
