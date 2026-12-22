import { assertEquals } from "./_assert.ts";
import { inkUp, levelY } from "../app/ui/js/ink_up.js";

Deno.test("an upright vial's level: empty at the bottom, full at the top, never outside", () => {
  const v = { h: 100, inset: 4 };
  assertEquals(levelY(0, v), 96);
  assertEquals(levelY(1, v), 4);
  assertEquals(levelY(0.5, v), 50);
  assertEquals(levelY(1.4, v), 4);
  assertEquals(levelY(-1, v), 96);
});

Deno.test("the ink fills the vial from its foot to a wave around its level, inside the glass", () => {
  const d = inkUp(60, 100, 0.5, { inset: 4, rc: 8, amp: 2, phase: 0 });
  assertEquals(d.startsWith("M4"), true);
  assertEquals(d.endsWith("Z"), true);
  const pts = [...d.matchAll(/L(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
  assertEquals(pts.every(([x, y]) => x >= 4 && x <= 56 && y >= 4 && y <= 96), true);
  const surface = pts.filter(([, y]) => Math.abs(y - 50) <= 2.01);
  assertEquals(surface.length >= 10, true);
});

Deno.test("two phases give the same commands, so CSS can move one wave into the other", () => {
  const shape = (p: number) => inkUp(60, 100, 0.3, { phase: p }).replace(/-?[\d.]+/g, "n");
  assertEquals(shape(0), shape(Math.PI));
});

Deno.test("an almost empty vial still shows its ink and keeps its rounded foot", () => {
  const d = inkUp(60, 100, 0.02, { inset: 4, rc: 8, amp: 2, phase: 0 });
  const ys = [...d.matchAll(/-?[\d.]+ (-?[\d.]+)/g)].map((m) => Number(m[1]));
  assertEquals(Math.max(...ys) <= 96 && Math.min(...ys) < 96, true);
  assertEquals(d.includes("NaN"), false);
});

Deno.test("a full vial's ink follows the glass's rounded shoulders", () => {
  const d = inkUp(60, 100, 1, { inset: 4, rc: 8, amp: 2, phase: 0 });
  const pts = [...d.matchAll(/L(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
  const [x0, y0] = pts[0], mid = pts[Math.floor(pts.length / 2) - 1];
  assertEquals([x0, y0], [4, 12], "at the glass's side the ink starts under the shoulder");
  assertEquals(mid[1] < 7, true, "and reaches the top in the middle");
});
