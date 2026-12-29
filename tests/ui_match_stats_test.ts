// The numbers of a match watched, as the card beside its video tells them (1.9.7): from the film alone.
import { assertEquals } from "./_assert.ts";
import { watchedMatch } from "../app/ui/js/views/match_stats.js";

type Any = Record<string, unknown>;
const spans = (...l: [number, number][]) => l, none = () => Array.from({ length: 8 }, () => spans());
const film = (o: Any = {}) => ({
  v: 1, len: 240, who: [0, 1, 2, 3, 4, 5, 6, 7], sure: [true, true], blind: [], hold: [[], []], ink: [null, null], check: {}, counts: [[[0, 100], [239, 0]], null],
  down: none().map((l, k) => (k === 0 ? spans([20, 28], [90, 98]) : k === 6 ? spans([50, 58]) : l)), ready: none().map((l, k) => (k === 0 ? spans([10, 15], [80, 90], [200, 240]) : k === 4 ? spans([60, 61]) : l)),
  eyes: { gauge: [], kills: [[30, 6], [51, 6], [200, null]] }, ...o,
});
const seat = (ord: number) => ({ ord, team: ord < 4 ? "us" : "them", isSelf: ord === 0, name: ord ? "" : "Kiri", weaponName: `W${ord}`, weaponImg: null, deaths: 9, specials: 9, kills: null, assists: null, role: null });
const match = (o: Any = {}) => ({ rule: "tower", outcome: "win", duration: 240, players: Array.from({ length: 8 }, (_, k) => seat(k)), film: film(), ...o });

Deno.test("the numbers of a match watched: who fell, the specials thrown, the splats of whoever films, and a knockout", () => {
  const m = watchedMatch(match());
  assertEquals([m.myScore, m.theirScore, m.knockout, m.outcome, m.durationSec], [100, 0, true, "win", 240]);
  // Three specials were ready: one thrown, one lost with its player, one still there at the end.
  assertEquals(m.players.map((p: Any) => [p.team, p.deaths, p.specials, p.kills]), [["mine", 2, 1, 3], ["mine", 0, 0, null], ["mine", 0, 0, null], ["mine", 0, 0, null], ["other1", 0, 1, null], ["other1", 0, 0, null], ["other1", 1, 0, null], ["other1", 0, 0, null]]);
});
Deno.test("the numbers of a match watched: nothing is made up when the picture did not tell", () => {
  const turf = watchedMatch(match({ rule: "turf", outcome: "draw", film: film({ counts: null, eyes: null }) }));
  assertEquals([turf.myScore, turf.theirScore, turf.knockout, turf.outcome, turf.players[0].kills], [null, null, false, "excluded", null]);
  assertEquals(watchedMatch(match({ outcome: "loss", film: film({ counts: [[[0, 100], [50, 60]], [[0, 100], [90, 20]]] }) })).theirScore, 80);
});
