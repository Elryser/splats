import { assertEquals } from "./_assert.ts";
import { seriesPowerSeen } from "../app/analyze/weapon_records.ts";
import { row } from "./fixtures/rows.ts";

Deno.test("Series weapon power seen in matches: latest and best of the current season only", () => {
  const rows = [
    row("2026-11-20T20:00:00Z", "win", { mode: "anarchy_series", weaponId: "W50", seriesPower: 2200 }),
    row("2026-12-02T20:00:00Z", "win", { mode: "anarchy_series", weaponId: "W50", seriesPower: 2010.5 }),
    row("2026-12-04T20:00:00Z", "loss", { mode: "anarchy_series", weaponId: "W50", seriesPower: 1990.1 }),
    row("2026-12-04T21:00:00Z", "win", { mode: "anarchy_open", weaponId: "W40" }),
  ];
  const m = seriesPowerSeen(rows, new Date("2026-12-06T18:00:00Z"));
  assertEquals(m.get("W50"), { now: 1990.1, max: 2010.5 });
  assertEquals(m.has("W40"), false);
});
