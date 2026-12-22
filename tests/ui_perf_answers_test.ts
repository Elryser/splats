import { assertEquals } from "./_assert.ts";
import { decisiveAnswer, factorAnswer, koAnswer, koBins, lossAnswer, medalAnswer, patchAnswer, shareAnswer } from "../app/ui/js/perf_answers.js";
import { sumWr } from "../app/ui/js/reliability.js";

const wr = (w: number, l: number) => sumWr([{ wins: w, losses: l }]);

Deno.test("your share of the team, against the 25 % of one player in four", () => {
  assertEquals(shareAnswer({ kills: 0.27, deaths: 0.23, paint: 0.25 }), ["moreKills", "lessDeaths"]);
  assertEquals(shareAnswer({ kills: 0.22, deaths: 0.28, paint: 0.25 }), ["lessKills", "moreDeaths"]);
  assertEquals(shareAnswer({ kills: 0.253, deaths: 0.247, paint: 0.25 }), ["even"]);
});

Deno.test("what makes you win: only a factor whose interval leaves zero, the strongest one", () => {
  const f = (stat: string, coef: number, lo: number, hi: number) => ({ stat, coef, lo, hi });
  assertEquals(factorAnswer({ enough: true, n: 80, factors: [f("deaths", -0.4, -0.9, -0.02), f("kills", 0.8, 0.1, 1.2), f("paint", 0.1, -0.3, 0.5)] }), { kind: "clear", stat: "kills", up: true });
  assertEquals(factorAnswer({ enough: true, n: 80, factors: [f("paint", 0.1, -0.3, 0.5)] }), { kind: "none" });
  assertEquals(factorAnswer({ enough: false, n: 41, factors: [] }), { kind: "need", have: 41, need: 60 });
});

Deno.test("decisive matches: every pressure moment together, against the other matches of your sets", () => {
  const d = (a: [number, number], b: [number, number], c: [number, number], o: [number, number]) => ({ mode: "x", setsWon: 3, setsLost: 2, sets: [], kinds: { matchPoint: wr(...a), elimination: wr(...b), final: wr(...c), other: wr(...o) } });
  assertEquals(decisiveAnswer([d([2, 1], [1, 1], [0, 1], [20, 10])])!.word, "need");
  assertEquals(decisiveAnswer([d([10, 9], [9, 9], [5, 5], [20, 18])])!.word, "same");
  assertEquals(decisiveAnswer([d([4, 18], [3, 12], [1, 6], [40, 20])])!.word, "worse");
  assertEquals(decisiveAnswer([d([4, 3], [3, 1], [2, 2], [10, 12])])!.word, "unsure");
  assertEquals(decisiveAnswer([]), null);
});

Deno.test("how you lose: by knockout, on time, or both", () => {
  const p = (koFast: number, koLate: number, timeClose: number, timeWide: number) => ({ total: { n: koFast + koLate + timeClose + timeWide, koFast, koLate, timeClose, timeWide } });
  assertEquals([lossAnswer(p(5, 4, 8, 11)), lossAnswer(p(9, 9, 2, 1)), lossAnswer(p(5, 5, 5, 5)), lossAnswer(p(1, 1, 0, 1)), lossAnswer(p(0, 0, 0, 0))], ["time", "ko", "even", "need", null]);
});

Deno.test("when you take the knockout: 30-second bins, and the fullest minute", () => {
  assertEquals(koBins([95, 100, 130, 299, 330]).filter((b) => b.n).map((b) => [b.from, b.n]), [[90, 2], [120, 1], [270, 1], [300, 1]]);
  assertEquals(koAnswer([130, 140, 150, 170, 60, 250]), { kind: "between", a: 2, b: 3, n: 4, of: 6 });
  assertEquals(koAnswer([30, 95, 150, 210, 260]), { kind: "spread" }, "nothing stands out");
  assertEquals(koAnswer([130, 140]), { kind: "need", have: 2, need: 5 });
});

Deno.test("objective medals: the rule where you get them the most, from 10 matches", () => {
  assertEquals(medalAnswer([{ rule: "zones", matches: 30, with: 6 }, { rule: "clams", matches: 20, with: 8 }, { rule: "tower", matches: 3, with: 3 }]), { rule: "clams" });
  assertEquals(medalAnswer([{ rule: "zones", matches: 4, with: 1 }]), null);
  assertEquals(medalAnswer([{ rule: "zones", matches: 40, with: 0 }]), null);
});

Deno.test("patches: one is named only when its gap with your average is sure", () => {
  const p = (version: string | null, w: number, l: number) => ({ version, from: null, wr: wr(w, l) });
  assertEquals(patchAnswer([p("11.0.0", 20, 40), p("12.0.0", 60, 20)], 0.55), { kind: "best", version: "12.0.0" });
  assertEquals(patchAnswer([p("11.0.0", 20, 40), p("12.0.0", 31, 29)], 0.55), { kind: "worst", version: "11.0.0" });
  assertEquals(patchAnswer([p("11.0.0", 30, 28), p("12.0.0", 31, 29)], 0.52), { kind: "none" });
});
