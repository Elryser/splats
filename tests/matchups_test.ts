import { assertEquals } from "./_assert.ts";
import { buildMatchups, recurring } from "../app/analyze/matchups.ts";
import { weaponClass } from "../app/analyze/weapon_class.ts";
import { match } from "./fixtures/team.ts";

const W = (n: number) => btoa(`Weapon-${n}`);

Deno.test("an enemy weapon counts once per match", () => {
  const rows = [
    ...match("win", {}, { enemyWeapons: [W(2010), W(2010), W(40), W(40)] }),
    ...match("loss", {}, { enemyWeapons: [W(2010), W(40), W(40), W(40)] }),
  ];
  const m = buildMatchups(rows);
  const charger = m.enemies.find((e) => e.weaponId === W(2010))!;
  assertEquals([charger.n, charger.wr.wins, charger.wr.losses], [2, 1, 1]);
});

Deno.test("weapon class follows the id range", () => {
  assertEquals([weaponClass(W(50)), weaponClass(W(210)), weaponClass(W(1010)), weaponClass(W(2030)), weaponClass(W(4050)), weaponClass(W(8010))],
    ["shooter", "blaster", "roller", "charger", "splatling", "splatana"]);
  assertEquals(weaponClass("not-an-id"), "unknown");
});

Deno.test("recurring opponents need three meetings", () => {
  const rows = [1, 2, 3].flatMap((i) => match(i === 2 ? "loss" : "win")).concat(match("win"));
  const rec = recurring(rows, 3);
  // enemy names repeat in every fixture match (Pother10..13): 4 matches each
  assertEquals(rec.length > 0, true);
  assertEquals(rec[0].against.n, 4);
  assertEquals(recurring(rows.slice(0, 16), 3).length, 0);
});

Deno.test("teammates: your win % with the players you queue with in Open and League, 5 matches or more", async () => {
  const { teammates } = await import("../app/analyze/matchups.ts");
  const withMode = (rows: ReturnType<typeof match>, mode: "anarchy_open" | "challenge" | "x") => rows.map((r) => ({ ...r, mode }));
  const rows = [
    ...[1, 2, 3, 4].flatMap((i) => withMode(match(i === 4 ? "loss" : "win"), "anarchy_open")),
    ...withMode(match("win"), "challenge"),
    ...[1, 2, 3, 4, 5, 6].flatMap(() => withMode(match("loss"), "x")), // solo queue: not counted
  ];
  const mates = teammates(rows, 5);
  assertEquals(mates.length, 3, "the 3 allies of every fixture match");
  assertEquals([mates[0].with.n, mates[0].with.wins], [5, 4]);
  assertEquals([mates[0].open.n, mates[0].league.n], [4, 1]);
  assertEquals(teammates(rows.slice(0, 32), 5).length, 0, "4 matches together: not yet");
});

Deno.test("matchups carry your overall win %, the yardstick of each weapon's", () => {
  const rows = [
    ...match("win", {}, { enemyWeapons: [W(2010), W(40), W(40), W(40)] }),
    ...match("win", {}, { enemyWeapons: [W(40), W(40), W(40), W(40)] }),
    ...match("loss", {}, { enemyWeapons: [W(2010), W(40), W(40), W(40)] }),
  ];
  const m = buildMatchups(rows);
  assertEquals([m.overall.wins, m.overall.losses], [2, 1]);
});

Deno.test("one weapon in detail: per rule against your usual there, and the maps where it hurts (1.4)", async () => {
  const { matchupDetail } = await import("../app/analyze/matchups.ts");
  const foe = W(2010);
  const mk = (o: "win" | "loss", rule: "zones" | "tower", weapon: string) => match(o, {}, { enemyWeapons: [weapon, W(40), W(40), W(40)] }).map((r) => ({ ...r, rule }));
  const list = [mk("loss", "zones", foe), mk("loss", "zones", foe), mk("win", "tower", foe), mk("win", "zones", W(50)), mk("win", "tower", W(50))];
  const stages = new Map(list.map((rows, i) => [rows[0].key, { stageId: i < 2 ? "S1" : "S2", stageName: i < 2 ? "Scorch Gorge" : "MakoMart" }]));
  const d = matchupDetail(list.flat(), stages, foe, "enemies");
  assertEquals(d.wr.n, 3);
  assertEquals(d.rules.map((r) => [r.rule, r.wr.wins, r.wr.losses, r.ref]), [["zones", 0, 2, 1 / 3], ["tower", 1, 0, 1]]);
  assertEquals(d.stages.map((s) => [s.stageName, s.wr.wins, s.wr.losses]), [["Scorch Gorge", 0, 2], ["MakoMart", 1, 0]]);
  assertEquals(matchupDetail(list.flat(), stages, foe, "allies").wr.n, 0);
});
