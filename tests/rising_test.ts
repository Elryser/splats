import { assertEquals } from "./_assert.ts";
import { risingWeapons } from "../app/analyze/rising.ts";
import type { MetaCount, MetaState } from "../app/analyze/top500.ts";
import { winRate } from "../app/analyze/stats.ts";

const count = (at: string, weapons: [string, number][]): MetaCount => ({
  at, seasonId: "s", seasonName: "S", total: weapons.reduce((a, [, n]) => a + n, 0),
  weapons: weapons.map(([weaponId, n]) => ({ weaponId, weaponName: weaponId.toUpperCase(), n })),
});
const state = (prev: [string, number][] | null, cur: [string, number][]): MetaState => ({
  current: count("2026-12-12T00:00:00Z", cur), reference: count("2026-12-12T00:00:00Z", cur),
  previous: prev ? count("2026-12-05T00:00:00Z", prev) : null,
});
const wr = (w: number, l: number) => winRate([...Array(w).fill({ outcome: "win" }), ...Array(l).fill({ outcome: "loss" })]);

Deno.test("weapons whose share of the Top 500 grew, the ones you lose to first", () => {
  const r = risingWeapons([
    // a: 40 → 60 of 500 (+4 pts); b: 20 → 30 (+2 pts); c: 4 → 8 (+0.8 pt: too little); d: stays.
    { rule: "zones", state: state([["a", 40], ["b", 20], ["c", 4], ["d", 436]], [["a", 60], ["b", 30], ["c", 8], ["d", 402]]) },
    // b also rises on Tower (+3 pts); never-seen e rises from nothing.
    { rule: "tower", state: state([["b", 10], ["d", 490]], [["b", 25], ["e", 10], ["d", 465]]) },
    { rule: "clams", state: state(null, [["a", 500]]) }, // no older count: nothing to compare
    { rule: "rainmaker", state: null },
  ], [
    { weaponId: "a", n: 12, wr: wr(9, 3) }, // 75 %: fine against it
    { weaponId: "b", n: 10, wr: wr(3, 7) }, // 30 %: under your 50 %
  ], 0.5);
  assertEquals(r.since, "2026-12-05T00:00:00Z");
  assertEquals(r.list.map((w) => [w.weaponId, w.worse, w.rises.map((x) => [x.rule, x.delta])]), [
    ["b", true, [["tower", 0.03], ["zones", 0.02]]],
    ["a", false, [["zones", 0.04]]],
    ["e", false, [["tower", 0.02]]],
  ]);
  assertEquals(r.list[2].against, null);
});
