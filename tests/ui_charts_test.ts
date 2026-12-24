import { assertEquals } from "./_assert.ts";
import { heatColor, linePath, scale } from "../app/ui/js/charts.js";

Deno.test("scale maps a domain to a range", () => {
  assertEquals(scale([0, 10], [0, 100])(5), 50);
  assertEquals(scale([0, 10], [100, 0])(10), 0);
  assertEquals(scale([5, 5], [0, 100])(5), 50); // flat domain stays centered
});

Deno.test("linePath draws inside the box with 4 y ticks", () => {
  const box = { w: 800, h: 230, pad: 12 };
  const r = linePath([{ x: 0, y: 2000 }, { x: 1, y: 2050 }, { x: 2, y: 2010 }], box);
  assertEquals(r.d.startsWith("M"), true);
  const coords = r.d.replace(/[ML]/g, " ").trim().split(/\s+/).map((p: string) => p.split(",").map(Number));
  assertEquals(coords.length, 3);
  for (const [x, y] of coords) {
    assertEquals(x >= box.pad && x <= box.w - box.pad, true);
    assertEquals(y >= box.pad && y <= box.h - box.pad, true);
  }
  assertEquals(r.yTicks.length, 4);
  assertEquals(r.yTicks[0].label <= 2000 && r.yTicks[3].label >= 2050, true);
  assertEquals(r.yTicks.every((t: { label: number }) => Number.isInteger(t.label)), true);
});

Deno.test("linePath with a shared domain and gaps", () => {
  const r = linePath([{ x: 0, y: null }, { x: 1, y: 10 }, { x: 2, y: 20 }], { w: 100, h: 100, pad: 0 }, { x: [0, 2], y: [0, 20] });
  assertEquals(r.d, "M50.0,50.0 L100.0,0.0");
  assertEquals(linePath([], { w: 100, h: 100, pad: 0 }).d, "");
});

Deno.test("heatColor gives readable text on every background", () => {
  for (const colors of ["lime", "mint", "safe"]) for (let p = 0; p <= 1; p += 0.01) {
    const c = heatColor(p, colors);
    assertEquals(/^rgb\(\d+,\d+,\d+\)$/.test(c.bg), true);
    assertEquals(c.contrast >= 4.5, true, `contrast ${c.contrast} at ${p}`);
  }
});

Deno.test("linePath keeps a gutter on the left for the y labels, so the line never crosses them (1.4)", () => {
  const box = { w: 800, h: 230, pad: 14, left: 52 };
  const r = linePath([{ x: 0, y: 1950 }, { x: 1, y: 2050 }], box);
  const xs = r.d.replace(/[ML]/g, " ").trim().split(/\s+/).map((p: string) => Number(p.split(",")[0]));
  assertEquals(xs, [52, 786]);
});

Deno.test("the heat map: green from 50 %, orange from 40 %, red under (1.9.3)", () => {
  const rgb = (p: number) => heatColor(p, "lime").bg.match(/\d+/g)!.map(Number);
  const [r5, g5] = rgb(0.5), [r4, g4] = rgb(0.45), [r3, g3] = rgb(0.35);
  assertEquals([g5 > r5, r4 > g4 && g4 > g3, r3 > 2 * g3], [true, true, true]);
  assertEquals(rgb(0.496)[1] > rgb(0.496)[0], true, "49.6 % is written 50 %: green");
});
