import { assertEquals } from "./_assert.ts";
import { buildSets, buildRoster, groupOpponents } from "../app/team/sets.ts";
import type { TeamRow } from "../app/analyze/performance.ts";

let clock = Date.parse("2026-12-03T20:00:00Z");
let n = 0;
/** One private match: you + 3 allies against 4 opponents. `gapMin` is the pause before it. */
function pm(outcome: "win" | "loss", allies: string[], enemies: string[], gapMin = 2, self: Partial<TeamRow> = {}): TeamRow[] {
  clock += gapMin * 60_000;
  const playedAt = new Date(clock).toISOString();
  clock += 300_000;
  const key = `k${n++}`;
  const base = { key, outcome, rule: "zones" as const, mode: "private" as const, durationSec: 300, playedAt, nameId: "0001", specialId: null, specialName: null };
  const p = (team: "mine" | "other1", name: string, isSelf = false): TeamRow => ({
    ...base, team, isSelf, uid: `u-${name}`, name, weaponId: "V2VhcG9uLTUw", weaponName: ".52 Gal", kills: 5, assists: 1, deaths: 4, specials: 2, paint: 900,
    ...(isSelf ? self : {}),
  });
  return [p("mine", "Me", true), ...allies.map((a) => p("mine", a)), ...enemies.map((e) => p("other1", e))];
}
const MY = ["Ally1", "Ally2", "Ally3"];
const A = ["A1", "A2", "A3", "A4"];
const B = ["B1", "B2", "B3", "B4"];

Deno.test("private matches split into sets by pause and by opponents", () => {
  const rows = [
    ...pm("win", MY, A, 0), ...pm("loss", MY, A), ...pm("win", MY, A), ...pm("loss", MY, A), ...pm("win", MY, A), // BO5 3-2
    ...pm("loss", MY, B), ...pm("win", MY, B), ...pm("win", MY, B), // other opponents: new set, BO3 2-1
    ...pm("win", MY, A, 45), ...pm("win", MY, A), // 45 min pause: new set, 2-0
  ];
  const sets = buildSets(rows);
  assertEquals(sets.map((s) => [s.matches.length, s.wins, s.losses, s.format]), [[5, 3, 2, "BO5"], [3, 2, 1, "BO3"], [2, 2, 0, "BO3"]]);
  assertEquals(sets[0].result, "win");
  assertEquals(sets[0].id, sets[0].matches[0].key);
});

Deno.test("a sub or one changed opponent keeps the same set", () => {
  const rows = [
    ...pm("win", MY, A, 0), ...pm("loss", MY, A),
    ...pm("win", ["Ally1", "Ally2", "Sub"], ["A1", "A2", "A3", "X9"]), // one change on each side
    ...pm("loss", ["Ally1", "Ally2", "Sub"], ["A1", "A2", "A3", "X9"]),
  ];
  const sets = buildSets(rows);
  assertEquals(sets.length, 1);
  assertEquals([sets[0].wins, sets[0].losses, sets[0].format], [2, 2, null]); // 2-2: no format
});

Deno.test("opponent teams are recognised across sets by their players", () => {
  const rows = [
    ...pm("win", MY, A, 0), ...pm("win", MY, A),
    ...pm("loss", MY, B, 3), ...pm("loss", MY, B),
    ...pm("win", MY, ["A1", "A2", "Z1", "Z2"], 60), ...pm("loss", MY, ["A1", "A2", "Z1", "Z2"]), // team A with 2 new players
  ];
  const teams = groupOpponents(buildSets(rows));
  assertEquals(teams.length, 2);
  const a = teams.find((t) => t.players.some((p) => p.id === "u-A1"))!;
  assertEquals([a.sets.length, a.setWins, a.setLosses, a.matchWins, a.matchLosses], [2, 1, 0, 3, 1]);
  assertEquals(a.id, "u-A1"); // the most frequent player names the team
});

Deno.test("roster lists your team's players with their stats", () => {
  const rows = [
    ...pm("win", MY, A, 0, { kills: 10 }), ...pm("loss", MY, A), ...pm("win", ["Ally1", "Ally2", "Sub"], A),
  ];
  const roster = buildRoster(rows);
  const me = roster.find((r) => r.isSelf)!;
  assertEquals([me.matches, me.wr.wins, me.wr.losses], [3, 2, 1]);
  assertEquals(me.perMin.kills, (10 + 5 + 5) / 15);
  assertEquals(roster.find((r) => r.name === "Sub")!.matches, 1);
  assertEquals(roster[0].isSelf, true); // you first, then by matches played
  assertEquals(roster.map((r) => r.name).slice(1, 3), ["Ally1", "Ally2"]);
});

Deno.test("set report totals each player over the set", async () => {
  const { setReport } = await import("../app/team/sets.ts");
  const rows = [...pm("win", MY, A, 0, { kills: 10 }), ...pm("loss", MY, A, 2, { kills: 2 })];
  const [set] = buildSets(rows);
  const r = setReport(set);
  assertEquals(r.players.length, 8);
  const me = r.players.find((p) => p.isSelf)!;
  assertEquals([me.matches, me.kills, me.deaths, me.team], [2, 12, 8, "mine"]);
  assertEquals(me.perMin.kills, 12 / 10);
  assertEquals(r.players.slice(0, 4).every((p) => p.team === "mine"), true); // your team first
  assertEquals(r.players[0].isSelf, true);
});

Deno.test("team names are voted by the players they were given to", async () => {
  const { nameOf, nameTeam } = await import("../app/team/sets.ts");
  const rows = [...pm("win", MY, A, 0), ...pm("win", MY, ["A1", "A2", "Z1", "Z2"], 60)];
  const [team] = groupOpponents(buildSets(rows));
  const names = nameTeam({}, team, "Kraken");
  assertEquals(nameOf(names, team), "Kraken");
  assertEquals(nameOf(nameTeam(names, team, ""), team), null); // empty name removes it
});

Deno.test("a match counts for a team only with 2 of its players beside you and none against you", async () => {
  const { matchOwners } = await import("../app/team/sets.ts");
  const rows = [
    ...pm("win", MY, A, 0), // 3 players with you
    ...pm("win", ["Ally1", "Ally2", "Rando"], A, 1), // 2 players and someone filling in
    ...pm("loss", ["Ally1", "Ally2", "Rando"], ["Ally3", "A2", "A3", "A4"], 1), // one of them against you
    ...pm("win", ["Ally1", "Rando", "Rando2"], A, 1), // only 1 of them
  ];
  const teams = [{ id: 1, members: ["u-Ally1", "u-Ally2", "u-Ally3", "u-Sub"] }];
  const own = matchOwners(rows, teams);
  const keys = [...new Set(rows.map((r) => r.key))];
  assertEquals(keys.map((k) => own.get(k) ?? null), [1, 1, null, null]);
});
