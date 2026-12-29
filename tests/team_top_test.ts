import { assertEquals } from "./_assert.ts";
import { openDb } from "../app/db/db.ts";
import { Repo } from "../app/db/repo.ts";
import type { CrownIndex } from "../app/analyze/crowns.ts";
import type { TeamRow } from "../app/analyze/performance.ts";
import { followTeamTop, readTeamTop, rollTeamTop, topOfTeam } from "../app/team/top500_team.ts";
import { facing, kindsOf } from "../app/team/against.ts";

const index = (players: CrownIndex["players"], over: Partial<CrownIndex> = {}): CrownIndex => ({ region: "ATLANTIC", seasonId: "s1", seasonName: "Hiver", start: null, end: null, at: "2026-12-28T06:00:00.000Z", final: false, players, ...over });
const people = [{ id: "u-aki", name: "Aki", nameId: "1111" }, { id: "u-sumi", name: "Sumi", nameId: "2222" }, { id: "me", name: "Moi", nameId: "3333", isSelf: true }];

Deno.test("the team in the top 500: the first reading says nothing, then who comes in, who comes back, and the best rank of the season", () => {
  const a = rollTeamTop(null, index({ "Aki#1111": [["zones", 412, 2712.3]], "Autre#9": [["zones", 1, 4000]] }), people);
  assertEquals([a.entered, a.state.players], [[], { "u-aki": { zones: { r: 412, p: 2712.3, was: null, best: 412 } } }]);
  const b = rollTeamTop(a.state, index({ "Aki#1111": [["zones", 389, 2720]], "Sumi#2222": [["tower", 500, null]], "Moi#3333": [["clams", 450, 2700]] }), people);
  // One's own entry is no news of the team's.
  assertEquals([b.entered, b.state.players["u-aki"].zones, b.state.players.me], [[{ id: "u-sumi", name: "Sumi", rule: "tower", rank: 500, power: null }], { r: 389, p: 2720, was: 412, best: 389 }, { clams: { r: 450, p: 2700, was: null, best: 450 } }]);
  const c = rollTeamTop(b.state, index({ "Aki#1111": [["zones", 401, 2705]] }), people);
  assertEquals([c.entered, c.state.players["u-aki"].zones, c.state.players["u-sumi"].tower], [[], { r: 401, p: 2705, was: 389, best: 389 }, { r: 0, p: null, was: 500, best: 500 }]);
  const d = rollTeamTop(c.state, index({ "Sumi#2222": [["tower", 480, 2650]] }), people);
  assertEquals([d.entered.map((e) => [e.name, e.rank]), d.state.players["u-sumi"].tower], [[["Sumi", 480]], { r: 480, p: 2650, was: null, best: 480 }]);
  // Another season: everybody starts again.
  const e = rollTeamTop(d.state, index({ "Aki#1111": [["zones", 300, 2800]] }, { seasonId: "s2" }), people);
  assertEquals([e.entered.map((x) => x.name), e.state.players["u-aki"].zones], [["Aki"], { r: 300, p: 2800, was: null, best: 300 }]);
});

Deno.test("the team in the top 500: kept once a day, told once, shown for one team or for all", () => {
  const repo = new Repo(openDb(":memory:"));
  repo.upsertAccount({ id: "acc", name: "Moi", nameId: "3333" });
  repo.saveTeam("acc", null, { name: "BH", event: null, members: [{ id: "u-aki", name: "Aki", nameId: "1111", sub: false }] });
  assertEquals([topOfTeam(repo, "acc", null), followTeamTop(repo, "acc", index({}), "fr-FR")], [null, []]);
  const told = followTeamTop(repo, "acc", index({ "Aki#1111": [["zones", 389, 2720.4]], "Moi#3333": [["clams", 50, 2900]] }), "fr-FR");
  assertEquals(told.map((x) => [x.key, x.title, x.body.replace(/\s/g, " ")]), [["teamtop:s1:u-aki:zones", "Aki entre dans le Top 500", "Défense de zone : 389e place, 2 720,4 XP."]]);
  assertEquals([topOfTeam(repo, "acc", null)!.list.map((p) => p.name), topOfTeam(repo, "acc", ["u-aki"])!.list.length, topOfTeam(repo, "acc", [])!.list.map((p) => p.name)], [["Moi", "Aki"], 2, ["Moi"]]);
  assertEquals(readTeamTop(repo, "acc")!.season, "s1");
});

Deno.test("against each kind of team: parts of the four in front, weapons met, never on two matches", () => {
  const id = (n: number) => btoa(`Weapon-${n}`), info = new Map([[2010, { range: 25, family: "Charger" }], [4010, { range: 24, family: "Splatling" }], [0, { range: 9, family: "Shooter" }], [20, { range: 9, family: "Shooter" }], [5010, { range: 12, family: "Maneuver" }], [40, { range: 13, family: "Shooter" }], [10, { range: 10, family: "Shooter" }]]);
  assertEquals([kindsOf([2010, 4010, 0, 20].map(id), info), kindsOf([0, 20, 5010, 10].map(id), info), kindsOf([0, 20, 5010].map(id), info), kindsOf([0, 20, 5010, 999999].map(id), info)], [["back2", "aggro2", "charger"], ["back0", "aggro3", "support"], [], []]);
  const match = (k: number, win: boolean, them: number[]) => [{ key: `k${k}`, team: "mine", isSelf: true, outcome: win ? "win" : "loss", rule: "zones", weaponId: id(40) }, ...them.map((n) => ({ key: `k${k}`, team: "other1", isSelf: false, outcome: win ? "win" : "loss", rule: "zones", weaponId: id(n), weaponName: `${n}` }))] as unknown as TeamRow[];
  const f = facing([...match(1, true, [2010, 4010, 0, 20]), ...match(2, false, [2010, 4010, 0, 0]), ...match(3, false, [2010, 40, 0, 20]), ...match(4, true, [0, 20, 5010, 10]), ...match(5, true, [0, 20, 5010]), ...match(6, true, [0, 20, 5010, 10])], info);
  assertEquals([f.n, f.all.wins, f.kinds.map((x) => [x.id, x.wr.wins, x.wr.n])], [5, 3, [["charger", 1, 3], ["aggro3", 2, 3]]]);
  // Twice the same weapon in front is one match met.
  assertEquals(f.weapons.map((w) => [w.weaponName, w.wr.wins, w.wr.n]), [["0", 3, 5], ["20", 3, 4], ["2010", 1, 3]]);
});
