import { assertEquals } from "./_assert.ts";
import { dueRotationAlerts } from "../app/coach/rotation_alerts.ts";
import type { RotationSlot } from "../app/schedules/schedules.ts";

const slot = (mode: RotationSlot["mode"], rule: RotationSlot["rule"], start: string): RotationSlot => ({
  mode, rule, start, end: new Date(Date.parse(start) + 2 * 3600_000).toISOString(),
  stages: [{ id: "S1", name: "Scorch Gorge", img: null }, { id: "S2", name: "Eeltail Alley", img: null }], event: null, variant: null,
});
const wr = (id: string) => (id === "S1" ? { n: 12, rate: 0.75 } : { n: 0, rate: null });

Deno.test("a wanted rotation is due in its first ten minutes", () => {
  const a = dueRotationAlerts([slot("x", "zones", "2026-12-04T18:00:00.000Z")], ["x:zones"], new Date("2026-12-04T18:04:00Z"), wr, "fr-FR");
  assertEquals(a.length, 1);
  assertEquals(a[0].key, "rotation:x:zones:2026-12-04T18:00:00.000Z");
  assertEquals(a[0].body.includes("Scorch Gorge 75 %"), true);
  assertEquals(a[0].body.includes("Eeltail Alley"), true);
});

Deno.test("an unwanted or old rotation is not due", () => {
  const slots = [slot("x", "tower", "2026-12-04T18:00:00.000Z"), slot("x", "zones", "2026-12-04T16:00:00.000Z")];
  assertEquals(dueRotationAlerts(slots, ["x:zones"], new Date("2026-12-04T18:04:00Z"), wr, "fr-FR"), []);
});

Deno.test("best maps: a ranked rotation starting with one of your best maps for its rule is announced, once", async () => {
  const { bestMapAlerts, bestStages } = await import("../app/coach/rotation_alerts.ts");
  // Zones: 50 % overall; S1 75 % on 12 matches (best), S2 40 %.
  const rec = new Map([["S1|zones", { w: 9, l: 3 }], ["S2|zones", { w: 4, l: 6 }], ["S3|zones", { w: 7, l: 11 }]]);
  const best = bestStages(rec);
  assertEquals(best.get("zones")?.map((s) => s.stageId), ["S1"]);
  const now = new Date("2026-12-04T18:04:00Z");
  const a = bestMapAlerts([slot("anarchy_series", "zones", "2026-12-04T18:00:00.000Z"), slot("x", "tower", "2026-12-04T18:00:00.000Z")], best, now, "fr-FR", []);
  assertEquals(a.map((x) => x.key), ["bestmaps:anarchy_series:zones:2026-12-04T18:00:00.000Z"]);
  assertEquals(a[0].body.includes("Scorch Gorge 75 %"), true);
  // Already announced by a wanted-rotation alert: not twice; Turf War and old rotations: never.
  assertEquals(bestMapAlerts([slot("anarchy_series", "zones", "2026-12-04T18:00:00.000Z")], best, now, "fr-FR", ["anarchy_series:zones"]), []);
  assertEquals(bestMapAlerts([slot("anarchy_series", "zones", "2026-12-04T16:00:00.000Z")], best, now, "fr-FR", []), []);
});
