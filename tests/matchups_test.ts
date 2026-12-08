import { assertEquals } from "./_assert.ts";
import { buildComps, buildMatchups, recurring } from "../app/analyze/matchups.ts";
import { isBackline, weaponClass } from "../app/analyze/weapon_class.ts";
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
  assertEquals([isBackline(W(2030)), isBackline(W(4000)), isBackline(W(4020)), isBackline(W(50))], [true, false, true, false]);
  assertEquals(weaponClass("not-an-id"), "unknown");
  const comps = buildComps(match("win", {}, { enemyWeapons: [W(2010), W(4020), W(40), W(40)] }));
  assertEquals(comps.theirBackline.find((b) => b.label === "2+")!.wr.n, 1);
});

Deno.test("recurring opponents need three meetings", () => {
  const rows = [1, 2, 3].flatMap((i) => match(i === 2 ? "loss" : "win")).concat(match("win"));
  const rec = recurring(rows, 3);
  // enemy names repeat in every fixture match (Pother10..13): 4 matches each
  assertEquals(rec.length > 0, true);
  assertEquals(rec[0].against.n, 4);
  assertEquals(recurring(rows.slice(0, 16), 3).length, 0);
});

Deno.test("comps count anchors and enemy specials once per match", () => {
  const rows = match("loss", {}, { enemyWeapons: [W(2030), W(4020), W(40), W(40)] });
  for (const r of rows) if (r.team !== "mine") { r.specialId = "U3BlY2lhbC0x"; r.specialName = "Trizooka"; }
  const comps = buildComps(rows);
  assertEquals(comps.theirAnchors.find((b) => b.label === "2+")!.wr.losses, 1);
  assertEquals(comps.myAnchors.find((b) => b.label === "0")!.wr.n, 1);
  assertEquals(comps.enemySpecials, [{ specialId: "U3BlY2lhbC0x", specialName: "Trizooka", n: 1, wr: comps.enemySpecials[0].wr }]);
  assertEquals(comps.enemySpecials[0].wr.losses, 1);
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
