import { assert_, assertEquals } from "./_assert.ts";
import { cleanShow, dropRead, emptyShow, fillFromMatch, fillFromPicture, giveGame, leftTeam, onMap, patchShow, score, type Seen, setScene, type Show, turnRead, wonBy } from "../app/studio/show.ts";

const AT = "2026-12-29T20:05:00.000Z", GUNS = ["g0", "g1", "g2", "g3", "g4", "g5", "g6", "g7"];
const seen = (over: Partial<Seen> = {}): Seen => {
  const left = over.left ?? [0, 34];
  return { at: AT, rule: "tower", stageId: "s1", sec: 192, left, winner: wonBy(left), players: GUNS.map((weaponId, place) => ({ place, name: "", weaponId, weaponName: `Arme ${place}`, deaths: place, specials: 2 })), ...over };
};
const set = (o: Record<string, unknown> = {}): Show => setScene(patchShow({ ...emptyShow(), own: null }, { bo: 5, a: { name: "Night Reef" }, b: { name: "Nautilus" }, ...o }), "live", new Date("2026-12-29T20:00:00.000Z"));

Deno.test("a match read on the picture counts by itself: the winner, the score, the map, the mode, the eight players", () => {
  const s = fillFromPicture(set(), seen(), "a")!, g = s.games[0];
  assertEquals([g.winner, g.a, g.b, g.ko, g.sec, g.rule, g.stageId, g.read], ["a", 100, 66, true, 192, "tower", "s1", true]);
  assertEquals(g.players!.map((p) => [p.side, p.weaponId, p.deaths]).slice(3, 5), [["a", "g3", 3], ["b", "g4", 4]]);
  // Nautilus was on the left this time.
  const t = fillFromPicture(s, seen({ left: [12, 40], at: "2026-12-29T20:12:00.000Z" }), "b")!;
  assertEquals([t.games[1].winner, t.games[1].a, t.games[1].b, t.games[1].ko, score(t)], ["b", 60, 88, false, { a: 1, b: 1 }]);
  // Kept as it is, and read again.
  assertEquals(cleanShow(JSON.parse(JSON.stringify(t))).games, t.games);
  // Nobody can tell who won: nothing is counted. Off air, or for a player who counts by hand, neither.
  assertEquals([fillFromPicture(set(), seen({ left: [40, 40] }), "a"), fillFromPicture({ ...set(), onAir: false }, seen(), "a"), fillFromPicture(set({ look: { auto: false } }), seen(), "a")], [null, null, null]);
});

Deno.test("the caster gave the point first: one map, not two, and their word stays", () => {
  const by = giveGame(set(), "a", new Date("2026-12-29T20:04:57.000Z")), s = fillFromPicture(by, seen(), "a")!;
  assertEquals([score(s), s.games[0].a, s.games[0].b], [{ a: 1, b: 0 }, 100, 66]);
  // The picture put the other team on the left: what the caster said tells it was wrong.
  const t = fillFromPicture(by, seen(), "b")!;
  assertEquals([score(t), t.games[0].a, t.games[0].b, t.games[0].players![0].side], [{ a: 1, b: 0 }, 100, 66, "a"]);
  // Much later, it is another map.
  assertEquals(score(fillFromPicture(by, seen({ at: "2026-12-29T20:12:00.000Z" }), "a")!), { a: 2, b: 0 });
});

Deno.test("whose team is on the left: yours when you play, else the names, else the weapons of the map before", () => {
  assertEquals(leftTeam({ ...set(), own: "b" }, seen()), { side: "b", sure: true });
  assertEquals(leftTeam(set(), seen()), { side: "a", sure: false });
  assertEquals(leftTeam(set({ look: { flip: true } }), seen()), { side: "b", sure: false });
  const named = seen({ players: GUNS.map((weaponId, place) => ({ place, name: place === 5 ? "Kiri" : "", weaponId, weaponName: "", deaths: 0, specials: 0 })) });
  assertEquals(leftTeam(set(), named, { a: ["kiri", "Sena"], b: ["Vex"] }), { side: "b", sure: true });
  const one = fillFromPicture(set(), seen(), "a")!, crossed = seen({ players: [...GUNS.slice(4), ...GUNS.slice(0, 4)].map((weaponId, place) => ({ place, name: "", weaponId, weaponName: "", deaths: 0, specials: 0 })) });
  assertEquals([leftTeam(one, seen()), leftTeam(one, crossed)], [{ side: "a", sure: true }, { side: "b", sure: true }]);
  // Told that it was the other way round: the last map changes hands, and the next one follows.
  const turned = turnRead(one);
  assertEquals([score(turned), turned.games[0].b, leftTeam(turned, seen()).side], [{ a: 0, b: 1 }, 100, "b"]);
});

Deno.test("the map being played, as soon as the picture tells it: a map planned later comes first", () => {
  const s = set({ games: [{ rule: "zones", stageId: "s7" }, { rule: "tower", stageId: "s1" }] });
  assertEquals(onMap(s, 0, { rule: "tower", stageId: null }).games.slice(0, 2).map((g) => [g.rule, g.stageId]), [["tower", "s1"], ["zones", "s7"]]);
  assertEquals(onMap(set(), 0, { rule: "clams", stageId: "s4" }).games[0].stageId, "s4");
  assertEquals(onMap(s, 0, { rule: "zones", stageId: null }).games[0].stageId, "s7");
});

Deno.test("SplatNet has the last word: its result takes the place of the one read, and a match that was no private battle comes off", () => {
  const own = { ...set(), own: "a" as const }, s = fillFromPicture(own, seen(), "a")!;
  const m = { key: "20261229T200145_aaaaaaaa-bbfd-4b2d-9b5d-ab8dfbbd4bed", playedAt: "2026-12-29T20:01:45.000Z", rule: "tower" as const, stageId: "s1", outcome: "win" as const, knockout: "win" as const, myScore: 100, theirScore: 64, durationSec: 192 };
  const t = fillFromMatch(s, m)!;
  assertEquals([score(t), t.games[0].key, t.games[0].b, t.games[0].read, t.games[0].players], [{ a: 1, b: 0 }, m.key, 64, false, null]);
  assertEquals(score(dropRead(s, Date.parse(AT) - 5000)), { a: 0, b: 0 });
  assert_(dropRead(s, Date.parse(AT) - 600_000) === s);
});
