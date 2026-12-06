import { assertEquals } from "./_assert.ts";
import { buildRecords, newRecords } from "../app/analyze/personal_records.ts";
import { row } from "./fixtures/rows.ts";

const at = (d: number, m: number) => new Date(Date.UTC(2026, 10, d, 18, m)).toISOString();

Deno.test("records: best match stats, win streak, best session, peak X Power per rule and Series power", () => {
  const rows = [
    row(at(1, 0), "win", { kills: 9, assists: 3, specials: 4, paint: 1200, xpBefore: 2000, xpAfter: 2010, mode: "x" }),
    row(at(1, 6), "win", { kills: 12, assists: 1, specials: 2, paint: 900 }),
    row(at(1, 12), "win", { kills: 3, assists: 9, specials: 6, paint: 1500 }),
    row(at(1, 18), "loss", { kills: 2, assists: 0, specials: 1, paint: 700, mode: "anarchy_series", seriesPower: 1987.5 }),
    row(at(2, 0), "win", { kills: 20, assists: 0, outcome: "excluded" }), // disconnects never count
    row(at(3, 0), "win", { rule: "tower", mode: "x", xpBefore: 2100, xpAfter: 2120 }),
  ];
  const r = Object.fromEntries(buildRecords(rows, 20).map((x) => [x.id, x]));
  assertEquals([r.kills.value, r.kills.key], [12, rows[1].key]);
  assertEquals(r.ka.value, 13);
  assertEquals([r.specials.value, r.paint.value], [6, 1500]);
  assertEquals(r.winStreak.value, 3);
  assertEquals(r.session.value, 2, "3 wins - 1 loss");
  assertEquals([r["xp:zones"].value, r["xp:tower"].value], [2010, 2120]);
  assertEquals(r.seriesPower.value, 1987.5);
});

Deno.test("new records: only values beaten since the last count, nothing the first time", () => {
  const before = { kills: 12, winStreak: 3 };
  const now = [{ id: "kills", value: 14 }, { id: "winStreak", value: 3 }, { id: "paint", value: 1500 }];
  assertEquals(newRecords(before, now).map((x) => [x.id, x.old]), [["kills", 12]]);
  assertEquals(newRecords(null, now), []);
});
