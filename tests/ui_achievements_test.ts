import { assertEquals } from "./_assert.ts";
import { FAMILIES as UI_FAMILIES, latest, nearest, progressOf, TIERS as UI_TIERS, waiting } from "../app/ui/js/ach_list.js";
import { markSize, SHAPES } from "../app/ui/js/ach_badge.js";
import { FAMILIES, LINES, TIERS } from "../app/analyze/achievements.ts";

const a = (id: string, over = {}) => ({ id, line: id.split(".")[0], tier: id.split(".")[1], fam: "feats", done: false, pct: 0, value: 0, max: 10, at: null, ...over });

Deno.test("closest: the next step of each line only, the furthest along first, no secret, nothing not begun", () => {
  const items = [a("k.b", { done: true, pct: 100 }), a("k.a", { pct: 84 }), a("k.o", { pct: 80 }), a("p.b", { pct: 99 }), a("z.b"), a("s.b", { fam: "secret", pct: 99 }), a("q.d", { pct: 84 })];
  assertEquals(nearest(items, 9).map((x) => x.id), ["p.b", "k.a", "q.d"]);
  assertEquals([...waiting(items)], ["k.o"]);
});

Deno.test("latest: by day, those from before SPLATS last and the rarest first", () => {
  assertEquals(latest([a("a.b", { done: true }), a("b.o", { done: true }), a("c.b", { done: true, at: "2026-12-01" }), a("d.b", { done: true, at: "2026-12-20" }), a("e.b")], 3).map((x: { id: string }) => x.id), ["d.b", "c.b", "b.o"]);
});

Deno.test("progress: what is left, and nothing for a deed done in one go", () => {
  assertEquals(progressOf(a("x.b", { value: 2017.5, max: 2200 })), { value: 2017.5, max: 2200, left: 182.5 });
  assertEquals([progressOf(a("x.b", { max: 1 })), progressOf(a("x.b", { done: true }))], [null, null]);
});

Deno.test("the page and the engine know the same families and tiers, and every number fits its badge", () => {
  assertEquals([UI_FAMILIES, UI_TIERS], [[...FAMILIES], [...TIERS]]);
  assertEquals(FAMILIES.every((f) => typeof (SHAPES as Record<string, string>)[f] === "string"), true);
  // An average of 0.66 em per figure, in the 58 units inside the outline.
  assertEquals(LINES.flatMap((l) => l.marks).filter((m) => [...m].length * markSize(m) * 0.66 > 58), []);
});
