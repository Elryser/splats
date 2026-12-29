import { assertEquals } from "./_assert.ts";
import {
  chapters, cleanCard, cleanShow, currentGame, emptyShow, fillFromMatch, giveGame, type MatchFacts, moment, needed, patchShow, score, setScene, type Show, undoGame, winnerOf,
} from "../app/studio/show.ts";

// 1.6: the show of the studio: a set (score, maps, casters), what is on air, and what a match played fills in.
const T0 = new Date("2026-12-22T20:00:00.000Z"), at = (min: number) => new Date(T0.getTime() + min * 60000);
const start = (over: Record<string, unknown> = {}): Show =>
  setScene(patchShow(emptyShow(), { kind: "set", bo: 5, own: "a", a: { name: "Nous" }, b: { name: "Eux" }, games: [["zones", "s1"], ["tower", "s2"], ["rainmaker", "s3"], ["clams", "s4"], ["zones", "s5"]].map(([rule, stageId]) => ({ rule, stageId })), ...over }), "live", T0);
const match = (over: Partial<MatchFacts> = {}): MatchFacts =>
  ({ key: "k1", playedAt: at(2).toISOString(), rule: "zones", stageId: "s1", outcome: "win", knockout: "win", myScore: 100, theirScore: 40, durationSec: 200, ...over });

Deno.test("a new show: five maps to fill, nothing on air, names and colours ready", () => {
  const s = emptyShow();
  assertEquals([s.kind, s.onAir, s.bo, s.games.length, s.scene, needed(s.bo), score(s), winnerOf(s)], ["set", false, 5, 5, "start", 3, { a: 0, b: 0 }, null]);
  assertEquals(cleanShow(JSON.parse(JSON.stringify(s))), s);
  assertEquals(cleanShow({ bo: 4, games: "x", scene: "party", a: { color: "red" }, casters: [{ name: " Kelpie ", role: 3 }] }).casters, [{ name: "Kelpie", role: "", at: "" }]);
  assertEquals(cleanCard({ value: "71\u00a0%", text: " a \n b" }, null), { id: "own", value: "71\u00a0%", text: "a b", until: null }); // "71" and "%" stay together
  assertEquals([cleanShow(null).bo, cleanShow({ a: { color: "red" } }).a.color], [5, s.a.color]);
});

Deno.test("the setup: best of, sides, colours, logos of a sane size; the maps already played stay", () => {
  let s = giveGame(start(), "a", T0);
  s = patchShow(s, { bo: 3, a: { name: "x".repeat(99), color: "#12ab9F", logo: "data:image/png;base64,AAAA" }, b: { logo: "javascript:alert(1)" }, own: "c" });
  assertEquals([s.games.length, s.games[0].winner, s.a.name.length, s.a.color, s.a.logo, s.b.logo, s.own], [3, "a", 40, "#12AB9F", "data:image/png;base64,AAAA", null, null]);
  s = patchShow(s, { bo: 7 });
  assertEquals([s.games.length, needed(7), currentGame(s)], [7, 4, 1]);
});

Deno.test("the score by hand: a map to a side, taken back, and nothing after the end of the set", () => {
  let s = start();
  const win = (x: Show, ...sides: ("a" | "b")[]) => sides.reduce((y, side) => giveGame(y, side, T0), x);
  s = win(s, "a", "b");
  assertEquals([score(s), currentGame(s)], [{ a: 1, b: 1 }, 2]);
  s = undoGame(s, "a");
  assertEquals([score(s), currentGame(s), s.games[0].winner], [{ a: 0, b: 1 }, 0, null]);
  s = win(s, "b", "b", "a", "a");
  assertEquals([score(s), winnerOf(s), currentGame(s)], [{ a: 0, b: 3 }, "b", null]);
});

Deno.test("a private battle fills the map in play: score, winner, and only once", () => {
  let s = fillFromMatch(start(), match())!;
  assertEquals([s.games[0], score(s), currentGame(s)], [{ rule: "zones", stageId: "s1", winner: "a", a: 100, b: 40, ko: true, sec: 200, key: "k1", at: null, players: null, read: false, open: false }, { a: 1, b: 0 }, 1]);
  assertEquals(fillFromMatch(s, match()), null);
  // You are the other side: the scores turn round. A counterpick already planned later takes its turn now.
  s = fillFromMatch(start({ own: "b" }), match({ rule: "rainmaker", stageId: "s3", outcome: "loss", knockout: null, myScore: 30, theirScore: 55 }))!;
  assertEquals([s.games[0].rule, s.games[0].winner, s.games[0].a, s.games[0].b, s.games[2].rule], ["rainmaker", "a", 55, 30, "zones"]);
  // An unplanned map replaces what was written.
  s = fillFromMatch(start(), match({ stageId: "s9" }))!;
  assertEquals([s.games[0].stageId, s.games.length], ["s9", 5]);
});

Deno.test("given by hand first: the match that arrives later is that map, not another one", () => {
  // Started at minute 2, given by hand at minute 6, sent by SplatNet after that.
  let s = giveGame(start(), "b", at(6));
  s = fillFromMatch(s, match())!;
  assertEquals([score(s), s.games[0].winner, s.games[0].a, currentGame(s)], [{ a: 1, b: 0 }, "a", 100, 1]);
  // The next one started after: it is the next map.
  s = fillFromMatch(giveGame(start(), "a", at(6)), match({ key: "k2", playedAt: at(8).toISOString(), rule: "tower", stageId: "s2" }))!;
  assertEquals([score(s), s.games[1].key], [{ a: 2, b: 0 }, "k2"]);
});

Deno.test("what never fills the set: before the show, a draw, no side of yours, off air, or turned off", () => {
  const none = (s: Show, m: MatchFacts) => fillFromMatch(s, m) === null;
  assertEquals([
    none(start(), match({ playedAt: at(-10).toISOString() })), none(start(), match({ outcome: "excluded" })), none(start({ own: null }), match()),
    none({ ...start(), onAir: false }, match()), none(patchShow(start(), { look: { auto: false } }), match()), none(patchShow(start(), { kind: "solo" }), match()),
  ], [true, true, true, true, true, true]);
});

Deno.test("on air: the first scene starts the show; a countdown only where it is asked", () => {
  const s = setScene(emptyShow(), "start", T0, { min: 5 });
  assertEquals([s.onAir, s.startedAt, s.scene, s.until], [true, T0.toISOString(), "start", at(5).toISOString()]);
  assertEquals(setScene(s, "live", at(6)).until, null);
  assertEquals(setScene(s, "live", at(6)).startedAt, T0.toISOString());
});

Deno.test("the chapters: from zero, in OBS's own time when it is known, one line per map", () => {
  let s = setScene(emptyShow(), "start", T0);
  s = moment(s, { kind: "start" }, T0, 2000);
  s = moment(s, { kind: "map", n: 1 }, at(3), 182000);
  s = moment(s, { kind: "mark", text: "énorme" }, at(4), null);
  assertEquals(chapters(s).map((c) => [c.ms, c.kind, c.n ?? null, c.text ?? null]), [[0, "start", null, null], [182000, "map", 1, null], [242000, "mark", null, "énorme"]]);
  // Without OBS, the clock of the show.
  let c = moment(moment(setScene(emptyShow(), "start", T0), { kind: "start" }, T0, null), { kind: "map", n: 1 }, at(2), null);
  c = moment(c, { kind: "map", n: 1 }, at(2), null); // twice the same map: kept once
  assertEquals(chapters(c).map((x) => x.ms), [0, 120000]);
});

Deno.test("1.7: the style of the score and the picture behind the screens; a show kept by 1.6 has the usual ones", () => {
  const old = cleanShow({ look: { place: "br", size: 120 } }).look;
  assertEquals([old.style, old.photo, old.place, old.size], ["block", true, "br", 120]);
  const s = patchShow(emptyShow(), { look: { style: "sides", photo: false } }).look;
  assertEquals([s.style, s.photo, patchShow(emptyShow(), { look: { style: "huge", photo: 1 } }).look.style], ["sides", false, "block"]);
});
