import { assertEquals } from "./_assert.ts";
import { buildWeek, weekStart } from "../app/analyze/weekly.ts";
import { row } from "./fixtures/rows.ts";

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
