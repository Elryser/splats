import { assertEquals } from "./_assert.ts";
import { row } from "./fixtures/rows.ts";
import { steady } from "../app/analyze/steady.ts";
import type { MatchRow, Rule } from "../app/types.ts";

let day = 0;
/** n matches, the first `wins` of every ten won, one a quarter of an hour. */
function run(rule: Rule, n: number, winsOfTen: number, extra: Partial<MatchRow> = {}) {
  return Array.from({ length: n }, (_, i) => row(new Date(Date.UTC(2026, 10, 1) + (day++) * 900_000).toISOString(), (i * 7) % 10 < winsOfTen ? "win" : "loss", { rule, ...extra }));
}

Deno.test("steady: what holds is the mode with enough matches and the surest win % above half", () => {
  const s = steady([...run("zones", 60, 6), ...run("tower", 12, 9), ...run("clams", 40, 4)]);
  assertEquals([s.solid!.kind, s.solid!.id, s.solid!.wr.n, s.solid!.wr.wins], ["rule", "zones", 60, 36]);
  assertEquals(s.solid!.blocks.map((b) => b.n), [15, 15, 15, 15]);
});

Deno.test("steady: nothing holds under half, or with too few matches", () => {
  assertEquals(steady([...run("zones", 60, 4), ...run("tower", 60, 5)]).solid?.id ?? null, "tower", "half of them is still something to lean on");
  assertEquals(steady(run("zones", 60, 3)).solid, null);
  assertEquals(steady([...run("zones", 20, 8), ...run("tower", 20, 8)]).solid, null);
});

Deno.test("steady: what goes down, told by thirds, never the one that holds", () => {
  const s = steady([...run("zones", 60, 6), ...run("tower", 20, 7), ...run("tower", 20, 5), ...run("tower", 20, 3)]);
  assertEquals(s.watch!.id, "tower");
  assertEquals(s.watch!.steps.map((x) => Math.round(x.rate! * 100)), [70, 50, 30]);
  assertEquals(s.solid!.id, "zones");
  assertEquals(steady([...run("zones", 60, 6), ...run("tower", 60, 5)]).watch, null, "steady is not going down");
});

Deno.test("steady: something to try is a weapon that promises more than the usual one in a mode, still to be confirmed", () => {
  const s = steady([...run("zones", 60, 6), ...run("tower", 50, 4), ...run("tower", 12, 7, { weaponId: "P", weaponName: "Pro" })]);
  assertEquals([s.tryIt!.kind, s.tryIt!.weaponId, s.tryIt!.rule, s.tryIt!.wr!.n, s.tryIt!.need], ["weapon", "P", "tower", 12, 18]);
  assertEquals(s.tryIt!.usual!.weaponId, "W");
});

Deno.test("steady: else the mode played the least, to know it better", () => {
  const s = steady([...run("zones", 60, 6), ...run("tower", 60, 5), ...run("clams", 6, 5)]);
  assertEquals([s.tryIt!.kind, s.tryIt!.rule, s.tryIt!.need], ["rule", "clams", 24]);
  assertEquals(steady([...run("zones", 60, 6), ...run("tower", 60, 5)]).tryIt, null);
});

Deno.test("steady: with one mode in the filter, the maps are compared", () => {
  const s = steady([...run("zones", 40, 7, { stageId: "A", stageName: "Alpha" }), ...run("zones", 40, 4, { stageId: "B", stageName: "Beta" })]);
  assertEquals([s.solid!.kind, s.solid!.id, s.solid!.name], ["map", "A", "Alpha"]);
});

Deno.test("steady: nothing to say about nothing", () => {
  assertEquals(steady([]), { solid: null, watch: null, tryIt: null });
});
