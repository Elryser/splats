import { assertEquals } from "./_assert.ts";
import { candidates, type Finding, pick, soonList } from "../app/analyze/insights.ts";
import { winRate } from "../app/analyze/stats.ts";
import type { Heatmap } from "../app/analyze/heatmap.ts";

const wr = (w: number, l: number) => winRate([...Array(w).fill({ outcome: "win" }), ...Array(l).fill({ outcome: "loss" })]);
const bucket = (label: string, w: number, l: number) => ({ label, wr: wr(w, l), small: w + l < 10, form: null });
const heat = (cells: [string, number, number][]): Heatmap => ({
  rules: ["zones"],
  rows: cells.map(([id, w, l]) => ({ stageId: id, stageName: `Map ${id}`, cells: [{ rule: "zones", wr: wr(w, l), low: w + l < 10 }] })),
});
const calm = {
  afterLosses: [bucket("0", 60, 50), bucket("1", 30, 25)],
  byIndex: [bucket("1", 30, 25), bucket("2", 30, 25)],
  overall: wr(110, 90),
  ideal: null,
  warmup: null,
};
const none = { heat: heat([]), enemies: [], overall: wr(110, 90), fatigue: calm, trial: null };
const byId = (fs: Finding[]) => Object.fromEntries(fs.map((f) => [f.id, f]));

Deno.test("a map in a rule is judged against your win % in that rule, with 20 matches at least", () => {
  // Map A: 10 - 24 (29 %), while the rule overall is 139 - 104 (57 %). Map C: 9 - 0, too few however good.
  const fs = byId(candidates({ ...none, heat: heat([["A", 10, 24], ["B", 120, 80], ["C", 9, 0]]) }));
  const a = fs["map:A:zones"];
  assertEquals([a.kind, a.stageId, a.rule, a.verdict, a.wr.n], ["map", "A", "zones", "worse", 34]);
  assertEquals(Math.round(a.ref * 1000), Math.round((139 / 243) * 1000));
  assertEquals(Math.round(a.impact * 10) / 10, Math.round((10 / 34 - 139 / 243) * 34 * 10) / 10, "wins lost against the rule's rate");
  assertEquals(fs["map:C:zones"], undefined, "9 matches: not a finding");
  assertEquals(fs["map:B:zones"], undefined, "a 2-point gap is a habit, not a finding");
});

Deno.test("a weapon faced is judged against your overall win %", () => {
  const fs = byId(candidates({
    ...none,
    enemies: [{ weaponId: "E1", weaponName: "E1", n: 40, wr: wr(12, 28) }, { weaponId: "E2", weaponName: "E2", n: 50, wr: wr(26, 24) },
      { weaponId: "E3", weaponName: "E3", n: 15, wr: wr(2, 13) }],
  }));
  assertEquals([fs["enemy:E1"].verdict, fs["enemy:E1"].weaponName, fs["enemy:E1"].ref], ["worse", "E1", 0.55]);
  assertEquals(fs["enemy:E2"], undefined, "52 % against 55 %: too small a gap");
  assertEquals(fs["enemy:E3"], undefined, "15 matches: under the 20 of a weapon");
});

Deno.test("sessions: after 2 losses in a row, the drop after N matches, a cold start", () => {
  const fs = byId(candidates({
    ...none,
    fatigue: {
      ...calm,
      afterLosses: [bucket("0", 80, 50), bucket("1", 30, 25), bucket("2", 6, 16), bucket("3+", 3, 10)],
      byIndex: [bucket("1", 5, 15), bucket("2", 30, 25), bucket("5", 30, 20), bucket("6", 8, 12), bucket("10+", 4, 6)],
      ideal: { length: 5, level: 0.58, after: 0.4 },
      warmup: { first: wr(8, 24), rest: wr(100, 80), firstForm: null, restForm: null, verdict: "cold" },
    },
  }));
  const tilt = fs["tilt"];
  assertEquals([tilt.wr.wins, tilt.wr.losses, tilt.verdict, tilt.ref], [9, 26, "worse", 0.55]);
  const len = fs["length"];
  assertEquals([len.length, len.wr.wins, len.wr.losses, len.ref], [5, 12, 18, 0.58], "matches 6 and later, against the level once warmed up");
  const cold = fs["warmup"];
  assertEquals([cold.first, cold.wr.n, cold.verdict, Math.round(cold.ref * 1000)], [2, 32, "worse", 556]);
});

Deno.test("sure counts everything that was compared: the same map among 100 others, or with 26 matches, is not (1.9.3)", () => {
  const others = (n: number) => Array.from({ length: n }, (_, i): [string, number, number] => [`x${i}`, 20, 20]);
  const verdict = (cells: [string, number, number][]) => byId(candidates({ ...none, heat: heat(cells) }))["map:A:zones"].verdict;
  assertEquals([verdict([["A", 11, 29], ["B", 200, 200]]), verdict([["A", 11, 29], ...others(99)]), verdict([["A", 6, 34], ...others(99)])], ["worse", "unsure", "worse"]);
  assertEquals(verdict([["A", 4, 22], ["B", 120, 80]]), "unsure", "26 matches: a trend at most");
});

Deno.test("the build on trial is never sure before its 30 matches", () => {
  const fs = byId(candidates({ ...none, trial: { n: 22, wins: 15, losses: 7, usualWins: 50, usualLosses: 50 } }));
  assertEquals([fs["trial"].verdict, fs["trial"].ref, fs["trial"].wr.n], ["unsure", 0.5, 22]);
  assertEquals(candidates({ ...none, trial: { n: 8, wins: 7, losses: 1, usualWins: 50, usualLosses: 50 } }).length, 0, "under 10 matches");
});

const f = (id: string, kind: Finding["kind"], verdict: Finding["verdict"], impact: number, n = 30, gap = impact / n): Finding => ({
  id, kind, verdict, impact, ref: 0.5, wr: { ...wr(Math.round(n * (0.5 + gap)), n - Math.round(n * (0.5 + gap))) },
});

Deno.test("three at most, the sure ones first by wins at stake, one per kind", () => {
  const all = [
    f("map:A", "map", "worse", -6.7), f("map:B", "map", "worse", -4), f("enemy:E1", "enemy", "worse", -10),
    f("tilt", "tilt", "worse", -7.75), f("trial", "trial", "unsure", 4, 22),
  ];
  assertEquals(pick(all).map((x) => x.id), ["enemy:E1", "tilt", "map:A"]);
});

Deno.test("a not-yet-sure finding only fills in, with 20 matches and an 8-point gap", () => {
  const all = [f("map:A", "map", "worse", -6.7), f("trial", "trial", "unsure", 4, 22), f("enemy:E1", "enemy", "unsure", 1.8, 30)];
  assertEquals(pick(all).map((x) => x.id), ["map:A", "trial"], "6-point gap on the weapon: left out");
  assertEquals(pick([f("trial", "trial", "unsure", 3, 18)]).length, 0, "18 matches");
});

Deno.test("Soon: what unlocks, how many matches and sessions are left", () => {
  assertEquals(soonList({ factorsN: 38, trial: null, perSession: 8 }), [{ id: "factors", have: 38, need: 60, sessions: 3 }]);
  assertEquals(soonList({ factorsN: 60, trial: { n: 12, target: 30 }, perSession: null }), [{ id: "trial", have: 12, need: 30, sessions: null }]);
  assertEquals(soonList({ factorsN: 80, trial: null, perSession: 6 }), []);
});
