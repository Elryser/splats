import { assertEquals } from "./_assert.ts";
import { duelSides, territory } from "../app/ui/js/duel.js";

const p = (name: string, team: string, kills: number | null, assists = 0, deaths = 0, specials = 0, paint = 1000, isSelf = false) =>
  ({ name, team, kills, assists, deaths, specials, paint, isSelf });

Deno.test("the territory follows the score and leaves room for both numbers", () => {
  assertEquals(territory({ myScore: 60, theirScore: 40, outcome: "win" }), [0.6, 0.4]);
  assertEquals(territory({ myScore: 100, theirScore: 0, outcome: "win" }), [0.78, 0.22]);
  assertEquals(territory({ myScore: 0, theirScore: 100, outcome: "loss" }), [0.22, 0.78]);
  assertEquals(territory({ myScore: null, theirScore: null, outcome: "win" }), [0.62, 0.38], "no score: only who won");
  assertEquals(territory({ myScore: null, theirScore: null, outcome: "loss" }), [0.38, 0.62]);
  assertEquals(territory({ myScore: null, theirScore: null, outcome: "excluded" }), [0.5, 0.5]);
  assertEquals(territory({ myScore: 0, theirScore: 0, outcome: "loss" }), [0.38, 0.62], "0 to 0 is not a split");
});

Deno.test("the players of each team go from the most to the least, on one scale", () => {
  const players = [p("a", "mine", 3, 2), p("me", "mine", 9, 3, 5, 3, 1200, true), p("x", "other1", 7, 1), p("y", "other1", 1, 1)];
  const d = duelSides(players, "ka");
  assertEquals(d.sides.map((s) => s.team), ["mine", "other1"]);
  assertEquals(d.sides[0].players.map((q: { p: { name: string }; value: number | null; width: number }) => [q.p.name, q.value, q.width]), [["me", 12, 1], ["a", 5, 5 / 12]]);
  assertEquals(d.sides.map((s) => s.total), [17, 10]);
  assertEquals(d.sides[1].players[0].width, 8 / 12);
});

Deno.test("each metric reads its own figure; a disconnected player goes last without a value", () => {
  const players = [p("gone", "mine", null, 0, 0, 0, 0), p("a", "mine", 1, 1, 4, 2, 900), p("b", "other1", 2, 0, 6, 1, 1500)];
  assertEquals(duelSides(players, "deaths").sides[0].players.map((q: { p: { name: string }; value: number | null; width: number }) => [q.p.name, q.value]), [["a", 4], ["gone", null]]);
  assertEquals(duelSides(players, "paint").sides.map((s) => s.total), [900, 1500]);
  assertEquals(duelSides(players, "specials").sides[0].total, 2);
});

Deno.test("a tricolour match keeps its three teams", () => {
  const players = [p("a", "mine", 1), p("b", "other1", 1), p("c", "other2", 1)];
  assertEquals(duelSides(players, "ka").sides.map((s) => s.team), ["mine", "other1", "other2"]);
});
