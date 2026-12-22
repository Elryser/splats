import { assertEquals } from "./_assert.ts";
import { mapCards } from "../app/ui/js/map_cards.js";
import { sumWr } from "../app/ui/js/reliability.js";

const wr = (w: number, l: number) => sumWr([{ wins: w, losses: l }]);
const row = (stageName: string, ...cells: [number, number][]) => ({
  stageId: stageName, stageName, stageImg: null,
  cells: cells.map(([w, l], i) => ({ rule: ["zones", "tower"][i], wr: wr(w, l), low: w + l < 10 })),
});
// Zones 60 %, Tower 40 % over all the maps.
const heat = {
  rules: ["zones", "tower"],
  rows: [row("Strong", [40, 10], [10, 10]), row("Weak", [10, 25], [6, 14]), row("New", [5, 0], [0, 2]), row("Tower only", [0, 0], [8, 10])],
};

Deno.test("maps are sorted into yours, to work on and not played enough", () => {
  const g = mapCards(heat);
  assertEquals(g.good.map((m: { name: string }) => m.name), ["Strong", "Tower only"]);
  assertEquals(g.work.map((m: { name: string }) => m.name), ["Weak"]);
  assertEquals(g.few.map((m: { name: string; n: number }) => [m.name, m.n]), [["New", 7]]);
});

Deno.test("a map is judged against what its own rules usually give, not against the overall rate", () => {
  // 44 % on a map played only in Tower Control is above a 40 % average in Tower Control.
  const t = mapCards(heat).good.find((m: { name: string }) => m.name === "Tower only")!;
  assertEquals(Math.round(t.wr.rate! * 100), 44);
  assertEquals(Math.round(t.ref! * 100), 40);
});

Deno.test("each group starts with the gaps that weigh the most matches", () => {
  const rows = [row("Small", [8, 2], [0, 0]), row("Big", [60, 30], [0, 0]), row("Rest", [10, 60], [0, 0])];
  assertEquals(mapCards({ rules: ["zones", "tower"], rows }).good.map((m: { name: string }) => m.name), ["Big", "Small"]);
});

Deno.test("an empty grid gives empty groups", () => {
  assertEquals(mapCards({ rules: [], rows: [] }), { refs: {}, good: [], work: [], few: [] });
});
