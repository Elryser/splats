import { assertEquals } from "./_assert.ts";
import { trialMarks, trialsIn } from "../app/ui/js/trial_match.js";
import { inTrial, type Trial } from "../app/analyze/trials.ts";
import { row } from "./fixtures/rows.ts";

Deno.test("the page and the engine mark the same matches", () => {
  const at = (h: number) => new Date(Date.UTC(2026, 11, 20, h)).toISOString();
  const trials: Trial[] = [
    { id: "a", name: "A", from: at(3), to: at(8), group: "anarchy", weaponId: "W" }, { id: "b", name: "B", from: at(5), to: null, group: null, weaponId: null },
    { id: "c", name: "C", from: at(5), to: null, group: "x", weaponId: "Z" },
  ];
  const rows = ["x", "anarchy_open", "anarchy_series", "turf", "fest", "private"].flatMap((mode, i) => [2, 3, 6, 8, 11].map((h) => row(at(h), "win", { mode: mode as "x", weaponId: i % 2 ? "W" : "Z" })));
  for (const t of trials) assertEquals(rows.map((m) => trialMarks(t, m)), rows.map((m) => inTrial(t, m)));
  assertEquals(trialsIn(trials, rows.slice(0, 1)), []);
  assertEquals(trialsIn(trials, rows).map((x: { id: string }) => x.id), ["a", "b", "c"]);
});
