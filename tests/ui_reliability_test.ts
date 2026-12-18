import { assertEquals } from "./_assert.ts";
import { REL_MIN, relClass, relKey, relVerdict, relWordKey, sumWr } from "../app/ui/js/reliability.js";
import { lookup } from "../app/ui/js/i18n.js";
import { winRate } from "../app/analyze/stats.ts";

const wr = (w: number, l: number) => winRate([...Array(w).fill({ outcome: "win" }), ...Array(l).fill({ outcome: "loss" })]);

Deno.test("one rule everywhere: under 10 matches nothing is judged", () => {
  assertEquals(REL_MIN, 10);
  assertEquals(relVerdict(wr(9, 0), 0.5), "few", "9 wins out of 9 is still too few");
  assertEquals(relVerdict(wr(0, 0), 0.5), "few");
  assertEquals(relVerdict(null, 0.5), "few");
  assertEquals(relVerdict(undefined, 0.5), "few");
});

Deno.test("sure only when your usual rate is outside the 95 % interval", () => {
  assertEquals(relVerdict(wr(18, 2), 0.5), "better", "90 % on 20: the interval starts above 50 %");
  assertEquals(relVerdict(wr(2, 18), 0.5), "worse");
  assertEquals(relVerdict(wr(13, 7), 0.5), "unsure", "65 % on 20 is not sure against 50 %");
  assertEquals(relVerdict(wr(13, 7), null), "unsure", "no reference, no verdict");
  // The same 65 % becomes sure with enough matches.
  assertEquals(relVerdict(wr(130, 70), 0.5), "better");
});

Deno.test("words and colours follow the verdict", () => {
  assertEquals(relKey("few"), "rel.few");
  assertEquals(relKey("better"), "rel.better");
  assertEquals(relKey("worse"), "rel.worse");
  assertEquals(relKey("unsure"), "rel.unsure");
  assertEquals(relClass("better"), "pos");
  assertEquals(relClass("worse"), "neg");
  assertEquals(relClass("unsure"), "");
  assertEquals(relClass("few"), "few");
});

Deno.test("win rates add up with their interval", () => {
  const s = sumWr([wr(3, 1), wr(2, 4), null]);
  assertEquals([s.wins, s.losses, s.n, s.rate], [5, 5, 10, 0.5]);
  const ref = wr(5, 5);
  assertEquals(Math.round(s.ci.lo * 1e6), Math.round(ref.ci.lo * 1e6));
  assertEquals(Math.round(s.ci.hi * 1e6), Math.round(ref.ci.hi * 1e6));
  assertEquals(sumWr([]).rate, null);
});

Deno.test("not sure: a small gap reads as usual, a big one as not yet sure", () => {
  assertEquals(relWordKey(wr(5, 4), 0.5), "rel.few");
  assertEquals(relWordKey(wr(18, 2), 0.5), "rel.better");
  assertEquals(relWordKey(wr(2, 18), 0.5), "rel.worse");
  assertEquals(relWordKey(wr(11, 9), 0.52), "rel.usual", "55 % against 52 %");
  assertEquals(relWordKey(wr(13, 7), 0.5), "rel.unsure", "65 % against 50 % on 20: a gap, not yet sure");
  assertEquals(relWordKey(wr(11, 9), null), "rel.unsure");
});

Deno.test("a key's One variant is used for n = 1 (\"1 match\")", () => {
  const d = { common: { matches: "{n} matchs", matchesOne: "{n} match", n: "{n} m." } };
  assertEquals(lookup(d, "common.matches", { n: 1 }), "{n} match");
  assertEquals(lookup(d, "common.matches", { n: 2 }), "{n} matchs");
  assertEquals(lookup(d, "common.matches", { n: 0 }), "{n} matchs");
  assertEquals(lookup(d, "common.n", { n: 1 }), "{n} m.", "no One variant: the key itself");
  assertEquals(lookup(d, "common.matches"), "{n} matchs");
  assertEquals(lookup(d, "common.missing", { n: 1 }), undefined);
});
