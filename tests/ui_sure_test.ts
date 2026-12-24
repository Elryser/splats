// 1.9.3: the colour of a win % is its level (green from 50 %, orange from 40 %, red under), and "sure" counts how many
// win rates were looked at: over a page of maps or weapons, chance alone must not make any of them stand out.
import { assertEquals } from "./_assert.ts";
import { chance, cutOf, level, levelClass, relVerdict, relWordKey, sumWr, sureCut, zOf } from "../app/ui/js/reliability.js";

const wr = (wins: number, losses: number) => sumWr([{ wins, losses }]);
const near = (a: number, b: number, d: number) => assertEquals([Math.abs(a - b) <= d, a, b], [true, a, b]);

Deno.test("a win % is green from 50 %, orange from 40 %, red under, as it is written on the page", () => {
  assertEquals([1, 0.5, 0.4951, 0.4949, 0.4, 0.3951, 0.3949, 0].map(level), ["up", "up", "up", "mid", "mid", "mid", "down", "down"]);
  assertEquals([wr(5, 5), wr(9, 11), wr(3, 17), wr(5, 4), wr(0, 0), null].map(levelClass), ["lv up", "lv mid", "lv down", "few", "few", "few"]);
});

Deno.test("the chance of a gap: that of the usual tables", () => {
  near(chance(wr(60, 40), 0.5), 0.0455, 0.0005); // z = 2
  near(chance(wr(50, 50), 0.5), 1, 1e-9);
  near(chance(wr(65, 35), 0.5), 0.0027, 0.0001); // z = 3
  near(chance(wr(400, 600), 0.5) * 1e10, 2.54, 0.05); // z = 6.32: far out, still exact enough to be sorted
  assertEquals([chance(wr(5, 0), 1), chance(wr(4, 1), 1)], [1, 0]);
  for (const p of [0.05, 0.01, 0.0003]) near(chance({ n: 400, rate: 0.5 + zOf(p) * 0.025 }, 0.5), p, p * 0.02);
});

Deno.test("sure from 30 matches only; from 10 to 29 a trend at most", () => {
  assertEquals([relVerdict(wr(27, 2), 0.5), relVerdict(wr(28, 2), 0.5), relVerdict(wr(2, 28), 0.5)], ["unsure", "better", "worse"]);
  assertEquals([relWordKey(wr(14, 6), 0.5), relWordKey(wr(18, 14), 0.5), relWordKey(wr(11, 10), 0.5), relWordKey(wr(5, 4), 0.5)], ["rel.trend", "rel.unsure", "rel.usual", "rel.few"]);
});

Deno.test("a list asks more of each of its win rates, the more so as it is long", () => {
  const one = wr(40, 22), flat = (n: number) => Array.from({ length: n }, () => wr(31, 31));
  assertEquals(relVerdict(one, 0.5), "better"); // alone: 2 chances in 100
  assertEquals(relVerdict(one, 0.5, cutOf([one, ...flat(20)], 0.5)), "unsure");
  // Those under 30 matches are not candidates: they do not count.
  assertEquals(cutOf([one, ...Array.from({ length: 50 }, () => wr(6, 6))], 0.5) >= chance(one, 0.5), true);
  // A strong one stays sure, and several real gaps help each other.
  const strong = wr(48, 14);
  assertEquals(relVerdict(strong, 0.5, cutOf([strong, ...flat(100)], 0.5)), "better");
  assertEquals(relVerdict(one, 0.5, cutOf([...Array.from({ length: 12 }, () => strong), one], 0.5)), "better");
  assertEquals([sureCut([]), cutOf(flat(10), 0.5)], [0.05, 0.005]);
});

Deno.test("a player who wins half of everything: a page shows something sure once in 20, not every time", () => {
  let s = 2026;
  const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 2 ** 32);
  const flip = (n: number) => {
    let w = 0;
    for (let i = 0; i < n; i++) if (rnd() < 0.5) w++;
    return wr(w, n - w);
  };
  for (const per of [30, 60, 200]) {
    let shown = 0;
    for (let k = 0; k < 400; k++) {
      const list = Array.from({ length: 100 }, () => flip(per)), cut = cutOf(list, 0.5);
      if (list.some((x) => ["better", "worse"].includes(relVerdict(x, 0.5, cut)))) shown++;
    }
    assertEquals([per, shown / 400 < 0.09], [per, true], `${per}: ${shown / 4} %`);
  }
});
