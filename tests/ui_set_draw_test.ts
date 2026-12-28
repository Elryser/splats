import { assert_, assertEquals } from "./_assert.ts";
import { drawMaps, keyOf, leftToPlay, poolOf, runOf } from "../app/ui/js/set_draw.js";

const RULES = ["zones", "tower", "rainmaker", "clams"];
const wr = (wins: number, losses: number) => ({ wins, losses, n: wins + losses, rate: wins + losses ? wins / (wins + losses) : null });
const cell = (rule: string, stageId: string, w = 0, l = 0) => ({ rule, stageId, stageName: stageId, wr: wr(w, l), vs: { wins: 0, losses: 0 } });
const pool = (stages = 12) => RULES.flatMap((r) => Array.from({ length: stages }, (_, i) => cell(r, `m${i}`)));
/** A die that gives the same rolls again. */
const die = (seed: number) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;

Deno.test("a fair draw: no map twice, never the same mode twice in a row, every mode as often as the others", () => {
  const seen = new Map<string, number>();
  for (let s = 1; s <= 600; s++) {
    const l = drawMaps(pool(), 7, { rnd: die(s) }), rules = l.map((k: string) => k.split("|")[0]), stages = l.map((k: string) => k.split("|")[1]), count = RULES.map((r) => rules.filter((x: string) => x === r).length);
    assertEquals([l.length, new Set(stages).size, rules.some((r: string, i: number) => r === rules[i - 1])], [7, 7, false]);
    assert_(Math.max(...count) - Math.min(...count) <= 1, rules.join());
    for (const k of l) seen.set(k, (seen.get(k) ?? 0) + 1);
  }
  // 600 draws of 7 over 48 squares: each about 87 times.
  assertEquals(seen.size, 48);
  assert_(Math.min(...seen.values()) > 50 && Math.max(...seen.values()) < 130, `${Math.min(...seen.values())} ${Math.max(...seen.values())}`);
});

Deno.test("a draw on the weak points: the maps lost come up more, those won seldom, and the same rules hold", () => {
  const p = pool(9).map((c) => (c.stageId === "m0" ? { ...c, wr: wr(1, 14) } : c.stageId === "m1" ? { ...c, wr: wr(14, 1) } : c));
  let bad = 0, good = 0;
  for (let s = 1; s <= 400; s++) {
    const l = drawMaps(p, 5, { kind: "weak", avg: 0.5, rnd: die(s) }), rules = l.map((k: string) => k.split("|")[0]);
    assertEquals([new Set(l.map((k: string) => k.split("|")[1])).size, rules.some((r: string, i: number) => r === rules[i - 1])], [5, false]);
    bad += Number(l.some((k: string) => k.endsWith("|m0")));
    good += Number(l.some((k: string) => k.endsWith("|m1")));
  }
  assert_(bad > 350 && good < 40, `${bad} ${good}`);
});

Deno.test("one line drawn again: the others stay, and it still fits between them", () => {
  const p = pool(), l = drawMaps(p, 5, { rnd: die(3) });
  for (let s = 1; s < 60; s++) {
    const again = drawMaps(p, 5, { rnd: die(s), keep: l.map((k: string, i: number) => (i === 2 ? null : k)) }), rules = again.map((k: string) => k.split("|")[0]);
    assertEquals([again.filter((_: string, i: number) => i !== 2), rules[2] === rules[1] || rules[2] === rules[3], new Set(again.map((k: string) => k.split("|")[1])).size], [l.filter((_: string, i: number) => i !== 2), false, 5]);
  }
});

Deno.test("a pool too small: a map comes back in another mode, and never twice the same square", () => {
  const p = ["zones", "tower"].flatMap((r) => ["a", "b"].map((s) => cell(r, s))), l = drawMaps(p, 7, { rnd: die(5) });
  assertEquals([l.length, new Set(l).size, l.map((k: string) => k.split("|")[0]).join() === "zones,tower,zones,tower" || l.map((k: string) => k.split("|")[0]).join() === "tower,zones,tower,zones"], [4, 4, true]);
  assertEquals(drawMaps([], 5), []);
});

Deno.test("the pool: the tournament's maps, or every map in every mode with the record known", () => {
  const stages = ["a", "b"].map((s) => ({ stageId: s, stageName: s })), cells = [cell("zones", "a", 3, 1)];
  assertEquals(poolOf({ maps: ["zones|a"], cells, stages, rules: RULES }).map(keyOf), ["zones|a"]);
  const all = poolOf({ maps: [], cells, stages, rules: RULES });
  assertEquals([all.length, all[0].wr.wins, all[1].wr.n], [8, 3, 0]);
});

Deno.test("the scrim as it goes: from the matches, or by hand, and the maps nobody had drawn", () => {
  const run = { list: ["zones|a", "tower|b", "clams|c"], done: { "tower|b": "loss" }, played: [{ key: "zones|a", outcome: "win", match: "m1" }, { key: "zones|z", outcome: "loss", match: "m2" }] };
  const r = runOf(run);
  assertEquals([r.lines.map((l: { outcome: string | null }) => l.outcome), r.wins, r.losses, r.next, r.lines[0].match, r.others.length], [["win", "loss", null], 1, 2, 2, "m1", 1]);
  assertEquals(runOf({ list: ["zones|a"], played: [{ key: "zones|a", outcome: "win" }] }).next, -1);
});

Deno.test("what is left: the best to ask for, the worst to refuse, without the maps already played", () => {
  const p = [cell("zones", "a", 9, 1), cell("tower", "a", 9, 1), cell("zones", "b", 8, 4), cell("tower", "c", 1, 9), cell("clams", "d", 5, 5), cell("clams", "e")];
  const l = leftToPlay(p, ["zones|a"], 0.5);
  assertEquals([l.n, l.ask.map(keyOf), l.avoid.map(keyOf)], [4, ["zones|b"], ["tower|c"]]);
});
