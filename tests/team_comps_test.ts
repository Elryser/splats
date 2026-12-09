import { assertEquals } from "./_assert.ts";
import { buildComps } from "../app/team/sets.ts";
import type { TeamRow } from "../app/analyze/performance.ts";

const side = (key: string, outcome: "win" | "loss", weapons: string[], team: TeamRow["team"] = "mine"): TeamRow[] =>
  weapons.map((w, i) => ({
    key, outcome, rule: "zones", mode: "private", durationSec: 300, playedAt: `2026-12-0${key.length}T20:00:00Z`, team,
    isSelf: team === "mine" && i === 0, uid: `${team}${i}`, name: `p${i}`, nameId: null, weaponId: w, weaponName: `W${w}`,
    specialId: null, specialName: null, kills: 1, assists: 1, deaths: 1, specials: 1, paint: 500,
  }));

Deno.test("compos: your side's 4 weapons, whoever holds them, with the win % of the matches they played", () => {
  const rows = [
    ...side("a", "win", ["1", "2", "3", "4"]), ...side("a", "loss", ["9", "9", "9", "9"], "other1"),
    ...side("bb", "loss", ["4", "3", "2", "1"]), // same comp, players swapped weapons
    ...side("ccc", "win", ["1", "2", "3", "5"]),
    ...side("dddd", "win", ["1", "2", "3"]), // someone left: no full comp
  ];
  const c = buildComps(rows);
  assertEquals(c.map((x) => [x.weapons.map((w) => w.weaponId), x.matches, x.wr.wins, x.wr.losses]), [
    [["1", "2", "3", "4"], 2, 1, 1],
    [["1", "2", "3", "5"], 1, 1, 0],
  ]);
  assertEquals(c[0].weapons[0].weaponName, "W1");
});

Deno.test("a compo played fewer than 10 decided matches is flagged as a small sample", () => {
  const rows = Array.from({ length: 10 }, (_, i) => side(`m${i}`, i % 2 ? "win" : "loss", ["1", "2", "3", "4"])).flat();
  assertEquals(buildComps(rows)[0].low, false);
  assertEquals(buildComps(rows.slice(4))[0].low, true);
});

Deno.test("a compo lists its weapons in the game's order (shooters, rollers, chargers…), from the SplatNet ids", () => {
  const id = (n: number) => btoa(`Weapon-${n}`);
  const c = buildComps(side("a", "win", [id(2010), id(1110), id(70), id(50)]))[0];
  assertEquals(c.weapons.map((w) => atob(w.weaponId)), ["Weapon-50", "Weapon-70", "Weapon-1110", "Weapon-2010"]);
});
