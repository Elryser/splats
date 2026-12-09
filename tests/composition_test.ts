import { assertEquals } from "./_assert.ts";
import { compositions, paintHeavy, profileOf, profilesByMap } from "../app/analyze/composition.ts";
import type { TeamRow } from "../app/analyze/performance.ts";

const id = (n: number) => btoa(`Weapon-${n}`);
// Game data: Range and family of a few weapons (Splattershot 12.9, Jr. 11.3, E-liter 31, Hydra 24.5, Inkbrush 7, Splatana 16.5).
const INFO = new Map([[40, { range: 12.9, family: "Shooter" }], [10, { range: 11.3, family: "Shooter" }], [2030, { range: 31, family: "Charger" }],
  [4020, { range: 24.5, family: "Spinner" }], [1100, { range: 7, family: "Brush" }], [8000, { range: 16.5, family: "Saber" }]]);
let k = 0;
const match = (outcome: "win" | "loss" | "excluded", mine: number[], theirs: number[], extra: { specials?: [string[], string[]] } = {}): TeamRow[] => {
  const key = `m${k++}`;
  const p = (team: "mine" | "other1", w: number, i: number, sp?: string) => ({
    key, outcome, rule: "zones", mode: "anarchy_open", durationSec: 300, playedAt: "2026-12-01T20:00:00Z", team, isSelf: team === "mine" && i === 0,
    uid: `${team}${i}`, name: "p", nameId: null, weaponId: id(w), weaponName: `W${w}`, specialId: sp ?? null, specialName: sp ?? null,
    kills: 1, assists: 1, deaths: 1, specials: 1, paint: 500,
  }) as TeamRow;
  return [...mine.map((w, i) => p("mine", w, i, extra.specials?.[0][i])), ...theirs.map((w, i) => p("other1", w, i, extra.specials?.[1][i]))];
};

Deno.test("a side's profile from the game's ranges: long (20 and over), short (12 and under), charger, average range", () => {
  assertEquals(profileOf([2030, 4020, 40, 1100].map(id), INFO, new Set()), { long: 2, short: 1, charger: true, avg: (31 + 24.5 + 12.9 + 7) / 4, paint: 0 });
  assertEquals(profileOf([40, 99].map(id), INFO, new Set()), null, "a weapon the game data does not know: no profile");
});

Deno.test("win % by descriptor, yours and theirs; exempted losses and incomplete sides left out", () => {
  k = 0;
  const rows = [
    ...match("win", [2030, 40, 40, 40], [40, 40, 40, 40]),
    ...match("win", [2030, 4020, 40, 40], [40, 40, 40, 1100]),
    ...match("loss", [40, 40, 40, 40], [2030, 4020, 40, 40]),
    ...match("excluded", [2030, 40, 40, 40], [40, 40, 40, 40]),
    ...match("win", [40, 40, 40], [40, 40, 40, 40]), // someone left
  ];
  const c = compositions(rows, INFO, new Set(), 1);
  assertEquals(c.n, 3);
  assertEquals(c.long.mine.map((b) => [b.label, b.wr.wins, b.wr.losses]), [["0", 0, 1], ["1", 1, 0], ["2+", 1, 0]]);
  assertEquals(c.long.gap.map((b) => [b.label, b.wr.n]), [["less", 1], ["even", 0], ["more", 2]]);
  assertEquals(c.charger.theirs.map((b) => [b.label, b.wr.n]), [["no", 2], ["yes", 1]]);
  assertEquals(c.short.theirs.find((b) => b.label === "1")!.wr.wins, 1);
  assertEquals(c.avgRange.map((b) => b.label), ["shorter", "even", "longer"]);
});

Deno.test("under the threshold a bucket says it has too few matches, never a verdict", () => {
  k = 0;
  const rows = match("win", [2030, 40, 40, 40], [40, 40, 40, 40]);
  const c = compositions(rows, INFO, new Set(), 10);
  assertEquals(c.long.mine.find((b) => b.label === "1")!.enough, false);
});

Deno.test("specials on each side: win % when your side or theirs has it", () => {
  k = 0;
  const rows = [
    ...match("win", [40, 40, 40, 40], [40, 40, 40, 40], { specials: [["Cooler", "x", "x", "x"], ["Kraken", "y", "y", "y"]] }),
    ...match("loss", [40, 40, 40, 40], [40, 40, 40, 40], { specials: [["x", "x", "x", "x"], ["Kraken", "y", "y", "y"]] }),
  ];
  const s = compositions(rows, INFO, new Set(), 1).specials;
  const kraken = s.find((x) => x.specialId === "Kraken")!;
  assertEquals([kraken.theirs.wins, kraken.theirs.losses, kraken.mine.n], [1, 1, 0]);
  assertEquals(s.find((x) => x.specialId === "Cooler")!.mine.wins, 1);
});

Deno.test("paint-heavy weapons: the top third by paint per minute among weapons seen 20 times or more", () => {
  const rows: TeamRow[] = [];
  const add = (w: number, paint: number, n: number) => {
    for (let i = 0; i < n; i++) rows.push({ ...match("win", [w], [])[0], paint, durationSec: 300 });
  };
  add(1100, 1500, 20); add(40, 900, 20); add(10, 1000, 20); add(2030, 400, 19); // E-liter seen 19 times: not counted
  assertEquals([...paintHeavy(rows)], [1100]);
});

Deno.test("scrims: your side's profile (long, short, charger) by map and mode, with its results", () => {
  k = 0;
  const rows = [
    ...match("win", [2030, 40, 40, 40], [40, 40, 40, 40]),
    ...match("loss", [40, 2030, 40, 40], [40, 40, 40, 40]), // same profile, players swapped
    ...match("win", [1100, 40, 40, 40], [40, 40, 40, 40]),
  ];
  const stages = new Map([["m0", { stageId: "A", stageName: "Alpha" }], ["m1", { stageId: "A", stageName: "Alpha" }], ["m2", { stageId: "B", stageName: "Beta" }]]);
  const p = profilesByMap(rows, stages, INFO, new Set(), 2);
  assertEquals(p.map((x) => [x.stageId, x.rule, x.long, x.short, x.charger, x.wr.wins, x.wr.losses, x.enough]), [
    ["A", "zones", 1, 0, true, 1, 1, true],
    ["B", "zones", 0, 1, false, 1, 0, false],
  ]);
});
