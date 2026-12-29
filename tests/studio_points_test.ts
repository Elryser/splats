import { assert_, assertEquals } from "./_assert.ts";
import { type PlayedGame, type PointsIn, talkingPoints } from "../app/studio/points.ts";
import { winRate } from "../app/analyze/stats.ts";

// 1.6: what a caster can say now, from the set and from your own record. Never a sentence the numbers do not carry.
const wr = (w: number, l: number) => winRate([...Array(w).fill({ outcome: "win" }), ...Array(l).fill({ outcome: "loss" })]);
const P = (name: string, side: "a" | "b", kills: number, deaths = 5, specials = 3, weaponId = "w1", crown = false) => ({ id: name, name, side, weaponId, weaponName: weaponId.toUpperCase(), kills, assists: 2, deaths, specials, crown });
const game = (n: number, winner: "a" | "b", over: Partial<PlayedGame> = {}): PlayedGame => ({ n, winner, a: winner === "a" ? 100 : 40, b: winner === "a" ? 40 : 100, ko: false, sec: 300, players: [], ...over });
const base = (over: Partial<PointsIn> = {}): PointsIn => ({ bo: 5, score: { a: 0, b: 0 }, names: { a: "Nous", b: "Eux" }, games: [], now: null, ruleName: "", stageName: "", own: null, self: null, ...over });
const ids = (i: PointsIn) => talkingPoints(i).map((p) => p.id);

Deno.test("the stakes: match point, a sweep, the last map, and what the losing side needs", () => {
  assertEquals(ids(base()), []);
  assert_(ids(base({ score: { a: 2, b: 1 } })).includes("matchPoint"));
  const sweep = ids(base({ score: { a: 2, b: 0 } }));
  assertEquals([sweep.includes("sweep"), sweep.includes("matchPoint"), sweep.includes("comeback")], [true, false, true]);
  assertEquals(talkingPoints(base({ score: { a: 2, b: 2 } }))[0].id, "decider");
  assertEquals(talkingPoints(base({ score: { a: 0, b: 2 } })).find((p) => p.id === "comeback")?.vars, { team: "Nous", n: 3 });
  assertEquals(ids(base({ score: { a: 3, b: 1 } })), []); // over: nothing left to play for
});

Deno.test("your record on this map: from five matches, with its size, best map only when it is", () => {
  const own = (w: number, l: number, best = false) => base({ now: { rule: "zones", stageId: "s" }, ruleName: "Zones", stageName: "Hagglefish", own: { side: "a", map: wr(w, l), best, vs: { wins: 0, losses: 0 }, rule: wr(0, 0) } });
  assertEquals(ids(own(2, 1)), []);
  const p = talkingPoints(own(12, 5, true))[0];
  assertEquals([p.id, p.rate, p.vars.n, p.sure], ["mapBest", 12 / 17, 17, false]);
  assertEquals([talkingPoints(own(30, 5))[0].id, talkingPoints(own(30, 5))[0].sure], ["mapOwn", true]);
  assertEquals(ids(own(0, 0)), ["mapNew"]);
  const vs = talkingPoints(base({ now: { rule: "zones", stageId: "s" }, own: { side: "b", map: wr(2, 1), best: false, vs: { wins: 3, losses: 1 }, rule: wr(0, 0) } }))[0];
  assertEquals([vs.id, vs.vars.w, vs.vars.l], ["mapVs", 3, 1]);
});

Deno.test("the players of the set: the most splats, first on several maps, few deaths, a weapon changed, a crown", () => {
  const games = [
    game(1, "a", { players: [P("Tide", "a", 10, 2), P("Reef", "a", 6), P("Dune", "b", 9, 9, 3, "w2", true)] }),
    game(2, "b", { players: [P("Tide", "a", 12, 3), P("Reef", "a", 5, 5, 8), P("Dune", "b", 8, 9, 2, "w3")] }),
  ];
  const all = talkingPoints(base({ score: { a: 1, b: 1 }, games }));
  const of = (id: string) => all.find((p) => p.id === id)?.vars;
  assertEquals(of("topKills"), { player: "Tide", n: 22 });
  assertEquals(of("leadKills"), { player: "Tide", k: 2, n: 2 });
  assertEquals(of("lowDeaths"), { player: "Tide", d: 2.5 });
  assertEquals(of("specials"), { player: "Reef", n: 11 });
  assertEquals(of("weaponNew"), { player: "Dune", n: 2, from: "W2", to: "W3" });
  assertEquals(of("crown"), undefined); // worn on the first map, not on the last one
  // Two players level: nobody is "the most".
  assertEquals(talkingPoints(base({ games: [game(1, "a", { players: [P("x", "a", 5), P("y", "b", 5)] })] })).some((p) => p.id === "topKills"), false);
});

Deno.test("1.9.7: on a map read on the picture, a player nobody named goes by the weapon, unless another one has it; what was not seen says nothing", () => {
  const read = (name: string, side: "a" | "b", weaponId: string, deaths: number | null, specials: number | null) => ({ ...P(name, side, 0, 0, 0, weaponId), id: `${side}${weaponId}`, kills: null, assists: null, deaths, specials });
  const one = (players: ReturnType<typeof read>[]) => talkingPoints(base({ games: [game(1, "a", { read: true, players })] })), of = (l: ReturnType<typeof talkingPoints>, id: string) => l.find((p) => p.id === id)?.vars;
  assertEquals(of(one([read("", "a", "w1", 2, 7), read("Kiri", "a", "w2", 5, 3), read("", "b", "w3", 6, 4)]), "specials"), { player: "W1", n: 7 });
  // The same weapon on both sides: its name says nothing of who it is.
  assertEquals(of(one([read("", "a", "w1", 2, 7), read("Kiri", "a", "w2", 5, 3), read("", "b", "w1", 6, 4)]), "specials"), undefined);
  // Joined in the middle of a map: the numbers of the set are not known.
  const two = [game(1, "a", { read: true, players: [read("Kiri", "a", "w1", null, null), read("Ora", "b", "w2", null, null)] }), game(2, "a", { read: true, players: [read("Kiri", "a", "w1", 1, 6), read("Ora", "b", "w2", 6, 2)] })];
  const l = talkingPoints(base({ score: { a: 1, b: 1 }, games: two })).map((p) => p.id);
  assertEquals([l.includes("specials"), l.includes("lowDeaths")], [false, false], l.join());
});

Deno.test("the maps played: close, knockouts, a fast one, more splats but behind", () => {
  const all = talkingPoints(base({ score: { a: 2, b: 1 }, games: [
    game(1, "a", { ko: true, sec: 95, players: [P("x", "a", 3), P("y", "b", 20)] }), game(2, "b", { a: 81, b: 88, players: [P("x", "a", 9), P("y", "b", 8)] }), game(3, "a", { ko: true, players: [P("x", "a", 9), P("y", "b", 8)] }),
  ] }));
  const of = (id: string) => all.find((p) => p.id === id)?.vars;
  assertEquals(of("close"), { n: 2, d: 7, x: 88, y: 81 });
  assertEquals(of("kos"), { k: 2, n: 3 });
  assertEquals(of("fastKo"), { n: 1, time: "1:35" });
  assertEquals(of("killsGap"), { team: "Eux", x: 36, y: 21 });
  assertEquals([all.length <= 8, all.every((p, i) => !i || all[i - 1].weight >= p.weight)], [true, true]);
});
