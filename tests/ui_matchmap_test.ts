import { assertEquals } from "./_assert.ts";
import { funnel, layout, matchMap } from "../app/ui/js/matchmap.js";
import { isSure, relVerdict, sumWr } from "../app/ui/js/reliability.js";

type Dot = { e: { weaponId: string }; x: number; y: number };
const e = (id: string, w: number, l: number) => ({ weaponId: id, weaponName: id, weaponImg: null, n: w + l, wr: sumWr([{ wins: w, losses: l }]) });

Deno.test("the funnel is where chance alone puts you: wide with few matches, narrow with many", () => {
  assertEquals(funnel(0.5, 100).map((v) => Math.round(v * 1000)), [402, 598]);
  const [a, b] = funnel(0.5, 30);
  assertEquals(Math.round((b - a) * 100), 36);
  assertEquals([funnel(0.5, 29), funnel(0.5, 1)], [[0, 1], [0, 1]], "under 30 matches, nothing stands out");
  const [c, d] = funnel(0.5, 100, 0.001);
  assertEquals([Math.round(c * 1000), Math.round(d * 1000)], [335, 665], "wider when there are more weapons");
});

Deno.test("a weapon outside the funnel is exactly one SPLATS calls sure", () => {
  for (const [w, l] of [[3, 27], [2, 18], [12, 20], [18, 12], [40, 20], [9, 21], [70, 50]]) {
    const wr = sumWr([{ wins: w, losses: l }]), v = relVerdict(wr, 0.5), [lo, hi] = funnel(0.5, wr.n);
    assertEquals(v === "better" || v === "worse", wr.rate! < lo || wr.rate! > hi, `${w}-${l}`);
  }
});

Deno.test("only the weapons met 10 times or more are on the map; the first shown is the sure one that costs the most", () => {
  const m = matchMap([e("a", 5, 4), e("b", 6, 24), e("c", 30, 30), e("d", 26, 6)], 0.5)!;
  assertEquals(m.dots.map((d: Dot) => d.e.weaponId), ["b", "c", "d"]);
  assertEquals(m.few, 1);
  assertEquals(m.pick, "b");
  assertEquals(m.sure.map((d: Dot) => d.e.weaponId), ["d", "b"], "the heaviest gap first");
  assertEquals(m.dots.map((d: Dot & { verdict: string }) => isSure(d.verdict)), m.dots.map((d: Dot & { e: { n: number; wr: { rate: number } } }) => {
    const [lo, hi] = funnel(0.5, d.e.n, m.cut);
    return d.e.wr.rate < lo || d.e.wr.rate > hi;
  }), "the band drawn is the one that decides");
  assertEquals([m.band.up[0], m.band.down[0]], [[0.03, 0], [0.03, 1]], "a full column up to 30 matches");
  assertEquals(m.dots.every((d: Dot) => d.x >= 0 && d.x <= 1 && d.y >= 0 && d.y <= 1), true);
  assertEquals(matchMap([e("a", 5, 4)], 0.5), null);
});

Deno.test("dots that would cover each other are pushed apart, inside the frame", () => {
  const out = layout([{ x: 0.5, y: 0.5 }, { x: 0.5, y: 0.5 }, { x: 0.505, y: 0.5 }], { w: 600, h: 400, gap: 32 });
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) assertEquals(Math.hypot((out[i].x - out[j].x) * 600, (out[i].y - out[j].y) * 400) >= 30, true);
  assertEquals(out.every((p: { x: number; y: number }) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1), true);
});
