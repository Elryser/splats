// What a map that has just ended was made of, for whoever comments the set (1.9.8).
import { assertEquals } from "./_assert.ts";
import { storyOf } from "../app/studio/story.ts";
import { type PointsIn, talkingPoints } from "../app/studio/points.ts";

type Line = [number, number][];
/** A counter that goes down by one every second of a stretch. */
const run = (from: number, to: number, n: number): Line => Array.from({ length: to - from }, (_, i) => [from + i, n - i - 1]);
const film = (left: Line, right: Line, down: Line[] = Array(8).fill([]), len = 300) => ({ v: 1, len, who: [0, 1, 2, 3, 4, 5, 6, 7], sure: [true, true] as [boolean, boolean], down, ready: Array(8).fill([]), counts: [left, right] as [Line, Line], hold: [[], []] as [Line, Line], blind: [], ink: [null, null] as [null, null], check: { seen: 9, of: 9, off: 0, covered: 1 } });

Deno.test("the story of a map: how far behind they were, the run that turned it, how many times the lead changed", () => {
  // The right leads by 38 points, then the left takes 45 in a row from 2:30 on.
  const s = storyOf(film([[0, 100], ...run(150, 195, 100)], [[0, 100], ...run(40, 78, 100)]), 0, 300)!;
  assertEquals([s.behind, s.turn, s.swaps, s.extra], [38, { time: 150, points: 45 }, 1, 0]);
  // Seen from the other side, had they won: never behind.
  assertEquals(storyOf(film([[0, 100], ...run(150, 170, 100)], [[0, 100], ...run(40, 78, 100)]), 1, 300)!.behind, 0);
});

Deno.test("the four down at once, for which side and how many times; a map that went on after the end of the clock", () => {
  const down: Line[] = [[], [], [], [], [[50, 58], [120, 128]], [[51, 59], [121, 129]], [[52, 60], [122, 130]], [[53, 61], [123, 131]]], s = storyOf(film([[0, 100], ...run(60, 90, 100)], [[0, 100]], down, 324), 0, 300)!;
  assertEquals([s.wipes, s.extra], [[2, 0], 24]);
});

Deno.test("said between two maps, after what the set itself says", () => {
  const i: PointsIn = {
    bo: 5, score: { a: 2, b: 1 }, names: { a: "Night Reef", b: "Nautilus" }, own: null, self: null, now: null, ruleName: "", stageName: "",
    games: [1, 2, 3].map((n) => ({ n, winner: n === 2 ? "b" : "a", a: 45, b: 38, ko: false, sec: 324, players: [] })),
    story: { n: 3, winner: "a", behind: 38, turn: { time: 150, points: 45 }, swaps: 3, wipes: { a: 2, b: 0 }, extra: 24 },
  };
  const l = talkingPoints(i), at = (id: string) => l.find((p) => p.id === id);
  assertEquals(l.slice(0, 3).map((p) => p.id), ["matchPoint", "cameBack", "turn"]);
  assertEquals([at("cameBack")?.vars, at("turn")?.vars, at("turn")?.value], [{ team: "Night Reef", n: 3, d: 38 }, { team: "Night Reef", n: 3, d: 45, time: "2:30" }, "+45"]);
  assertEquals([at("swaps")?.vars, at("wipes")?.vars, at("extra")?.vars], [{ n: 3, d: 3 }, { team: "Night Reef", n: 3, d: 2 }, { n: 3, d: 24 }]);
  // Nothing worth a sentence: nothing is said of it.
  const dull = talkingPoints({ ...i, story: { n: 3, winner: "a", behind: 6, turn: null, swaps: 1, wipes: { a: 1, b: 0 }, extra: 2 } }).map((p) => p.id);
  assertEquals(["cameBack", "turn", "swaps", "wipes", "extra"].filter((x) => dull.includes(x)), []);
  assertEquals(talkingPoints({ ...i, story: null }).some((p) => p.id === "turn"), false);
});
