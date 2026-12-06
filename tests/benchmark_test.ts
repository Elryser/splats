import { assertEquals } from "./_assert.ts";
import { sameWeaponBenchmark } from "../app/analyze/benchmark.ts";
import { match } from "./fixtures/team.ts";

const W50 = "V2VhcG9uLTUw", W40 = "V2VhcG9uLTQw";
const r2 = (x: number | null) => (x == null ? null : Math.round(x * 100) / 100);

Deno.test("you against the players of your lobbies who play the same weapon, per minute", () => {
  const rows = Array.from({ length: 8 }, () =>
    match("win", { kills: 8, assists: 2, deaths: 4, specials: 3, paint: 1200 }, { enemyWeapons: [W50, W50, W40, W40] })).flat();
  const b = sameWeaponBenchmark(rows, W50)!;
  assertEquals(b.basis, "weapon");
  assertEquals([b.me.n, b.others.n], [8, 16]);
  assertEquals([r2(b.me.ka), r2(b.others.ka), r2(b.me.deaths), r2(b.others.deaths)], [2, 1.4, 0.8, 1]);
  assertEquals([r2(b.me.paint), r2(b.others.paint)], [240, 200]);
});

Deno.test("too few players with the weapon: compared to its weapon class", () => {
  const rows = Array.from({ length: 8 }, () => match("win", { kills: 8 }, {})).flat();
  const b = sameWeaponBenchmark(rows, W50)!;
  assertEquals([b.basis, b.others.n], ["class", 56]);
});

Deno.test("no benchmark for a weapon you never played", () => {
  const rows = match("win", {}, {});
  assertEquals(sameWeaponBenchmark(rows, "V2VhcG9uLTEwMTA="), null);
});
