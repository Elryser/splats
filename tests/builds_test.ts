import { assertEquals } from "./_assert.ts";
import {
  abilityEffects,
  buildCurve,
  type BuildMatch,
  clusterBuilds,
  closeBuilds,
  compareStat,
  currentTrial,
  otherBuilds,
  perMin,
} from "../app/analyze/builds.ts";
import type { GearPiece, Outcome } from "../app/types.ts";

const pw = (key: string) => ({ key, name: key.toUpperCase() });
const piece = (main: string, subs: string[]): GearPiece => ({ key: null, name: "", brandId: null, main: pw(main), subs: subs.map(pw) });
type Gear = BuildMatch["gear"];
/** 29 special, 10 swim, 9 ink (AP) */
const SPC: Gear = { head: piece("spc", ["spc", "spc", "spc"]), clothes: piece("spc", ["ink", "ink", "ink"]), shoes: piece("swim", []) };
/** One sub moved from special to swim: 26 special, 13 swim, 9 ink. */
const SPC_NEAR: Gear = { head: piece("spc", ["spc", "spc", "swim"]), clothes: piece("spc", ["ink", "ink", "ink"]), shoes: piece("swim", []) };
/** 19 special, 20 swim, 9 ink */
const SWIM: Gear = { head: piece("spc", ["spc", "spc", "spc"]), clothes: piece("swim", ["ink", "ink", "ink"]), shoes: piece("swim", []) };

let n = 0;
function m(gear: Gear, outcome: Outcome = "win", o: Partial<BuildMatch> = {}): BuildMatch {
  n++;
  return {
    key: `k${n}`, playedAt: new Date(Date.UTC(2026, 11, 1) + n * 600_000).toISOString(), mode: "x", rule: "zones", outcome,
    durationSec: 300, kills: 5, deaths: 5, specials: 5, paint: 1000, gear, xpBefore: null, xpAfter: null, anarchyPower: null, seriesPower: null, ...o,
  };
}

Deno.test("builds one sub apart are the same build", () => {
  assertEquals(closeBuilds(SPC, SPC_NEAR), true);
  assertEquals(closeBuilds(SPC, SWIM), false);
  const c = clusterBuilds([m(SPC), m(SPC), m(SPC_NEAR), m(SWIM)]);
  assertEquals(c.clusters.map((x) => [x.n, x.variants]), [[3, 2], [1, 1]]);
  assertEquals(c.clusters[0].abilities[0], { key: "spc", name: "SPC", ap: 29 }, "the most played variant names the build");
});

Deno.test("per-minute stats weigh matches by their length", () => {
  const rows = [m(SPC, "win", { specials: 10, durationSec: 300 }), m(SPC, "win", { specials: 2, durationSec: 60 })];
  assertEquals(perMin(rows, "specials"), 2); // 12 specials in 6 minutes
});

Deno.test("a stat difference is called only when it holds", () => {
  const few = compareStat([m(SPC, "win", { specials: 9 })], [m(SPC)], "specials");
  assertEquals(few.verdict, "few");
  const a = Array.from({ length: 30 }, (_, i) => m(SPC, "win", { specials: 8 + (i % 3) }));
  const b = Array.from({ length: 30 }, (_, i) => m(SWIM, "win", { specials: 4 + (i % 3) }));
  const sure = compareStat(a, b, "specials");
  assertEquals([sure.verdict, Math.round(sure.delta! * 100)], ["better", 80]);
  assertEquals(compareStat(a, b, "deaths").verdict, "same");
  const more = Array.from({ length: 30 }, (_, i) => m(SPC, "win", { deaths: 8 + (i % 3) }));
  assertEquals(compareStat(more, b, "deaths").verdict, "worse", "more deaths is worse");
});

Deno.test("a new build is followed as a trial against the usual one", () => {
  const usual = Array.from({ length: 40 }, () => m(SPC));
  const trial = Array.from({ length: 12 }, (_, i) => m(SWIM, i % 2 ? "win" : "loss", { specials: 7 }));
  const t = currentTrial([...usual, ...trial])!;
  assertEquals([t.n, t.target, t.wins, t.losses], [12, 30, 6, 6]);
  assertEquals(t.diff.map((d) => [d.key, d.ap]), [["swim", 10], ["spc", -10]]);
  assertEquals(t.stats.specials.verdict, "better");
  assertEquals(currentTrial(usual), null, "the usual build is no trial");
  const done = Array.from({ length: 30 }, () => m(SWIM));
  assertEquals(currentTrial([...usual, ...done]), null, "a build past 30 matches is no longer a trial");
});

Deno.test("the other players of the weapon are grouped by their two main abilities", () => {
  const others = [
    ...Array.from({ length: 6 }, () => ({ gear: SPC, outcome: "win" as Outcome, durationSec: 300, deaths: 4, specials: 6, paint: 900 })),
    ...Array.from({ length: 2 }, () => ({ gear: SWIM, outcome: "loss" as Outcome, durationSec: 300, deaths: 4, specials: 3, paint: 900 })),
  ];
  const g = otherBuilds(others);
  assertEquals(g.n, 8);
  assertEquals(g.groups.map((x) => [x.abilities.map((a) => a.key).join("+"), x.n, Math.round(x.share * 100)]), [["spc+swim", 6, 75], ["swim+spc", 2, 25]]);
  assertEquals(g.groups[0].specials, 1.2);
});

Deno.test("an ability's effect needs it to have varied", () => {
  const rows = [
    ...Array.from({ length: 20 }, (_, i) => m(SPC, "win", { specials: 8 + (i % 2) })), // 29 special
    ...Array.from({ length: 20 }, (_, i) => m(SWIM, "win", { specials: 5 + (i % 2) })), // 19 special
  ];
  const e = abilityEffects(rows);
  const spc = e.find((x) => x.key === "spc")!;
  assertEquals([spc.verdict, spc.stat, Math.round(spc.perTen! * 100) / 100], ["effect", "specials", 0.6]);
  const ink = e.find((x) => x.key === "ink")!;
  assertEquals(ink.verdict, "flat", "9 ink in every build: nothing to measure");
});

Deno.test("the curve follows the page's mode: XP, Series power, Open power, or the running win-loss", () => {
  const rows = [
    m(SPC, "win", { mode: "x", rule: "zones", xpAfter: 2010 }),
    m(SPC, "loss", { mode: "anarchy_series", seriesPower: 1900 }),
    m(SPC, "win", { mode: "anarchy_open", anarchyPower: 1700 }),
    m(SPC, "win", { mode: "turf" }),
    m(SPC, "win", { mode: "private" }),
    m(SPC, "loss", { mode: "x", rule: "tower", xpAfter: 1950 }),
  ];
  const by = new Map(rows.map((r) => [r.key, "b1"]));
  assertEquals(buildCurve(rows, by, { group: "x" }).metric, "xp");
  assertEquals(buildCurve(rows, by, { group: "x" }).points.map((p) => p.xp), [2010], "the most played rule first");
  assertEquals(buildCurve(rows, by, { group: "x", rule: "tower" }).points.map((p) => p.xp), [1950]);
  const an = buildCurve(rows, by, { group: "anarchy" });
  assertEquals([an.metric, an.choices, an.points.map((p) => p.xp)], ["series", ["series", "open"], [1900]]);
  assertEquals(buildCurve(rows, by, { group: "anarchy", curve: "open" }).points.map((p) => p.xp), [1700]);
  const all = buildCurve(rows, by, { group: "all" });
  assertEquals([all.metric, all.points.map((p) => p.xp)], ["net", [1, 0, 1, 0]], "X and Anarchy only, +1 a win, −1 a loss");
  assertEquals(buildCurve(rows, by, { group: "turf" }).metric, null);
});
