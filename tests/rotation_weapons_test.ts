import { assertEquals } from "./_assert.ts";
import { weaponsForRotation } from "../app/analyze/rotation_weapons.ts";
import { row } from "./fixtures/rows.ts";

Deno.test("weapons for a rotation: your record on its rule and maps, small samples pulled to the average", () => {
  const d = (i: number, h: number) => `2026-11-${String(10 + i).padStart(2, "0")}T${h}:00:00Z`;
  const rows = [
    ...Array.from({ length: 10 }, (_, i) => row(d(i, 20), i < 8 ? "win" : "loss", { mode: "x", rule: "clams", stageId: "S3", weaponId: "A" })),
    ...Array.from({ length: 10 }, (_, i) => row(d(i, 21), i < 4 ? "win" : "loss", { mode: "x", rule: "clams", stageId: "S3", weaponId: "B" })),
    ...Array.from({ length: 3 }, (_, i) => row(d(i, 22), "win", { mode: "x", rule: "clams", stageId: "S3", weaponId: "C" })),
    ...Array.from({ length: 6 }, (_, i) => row(d(i, 23), "win", { mode: "private", rule: "clams", stageId: "S3", weaponId: "D" })),
  ];
  const out = weaponsForRotation(rows, "clams", ["S3", "S7"]);
  assertEquals(out.map((w) => w.weaponId), ["A", "B"]); // C: under 5 matches on the rule; D: private battles only
  assertEquals([out[0].n, out[0].wins, out[0].ruleN], [10, 8, 10]);
  assertEquals(out[0].score > 0.6 && out[0].score < 0.8, true);
});

Deno.test("no weapon for a rule you have not played enough", () => {
  assertEquals(weaponsForRotation([row("2026-11-10T20:00:00Z", "win", { rule: "tower" })], "tower", ["S1"]), []);
});
