import { assert_, assertEquals } from "./_assert.ts";
import { draw, drawRail, type Place } from "./vision_draw.ts";
import { STRIP } from "../app/ui/js/vision/hud.js";
import { RAIL } from "../app/ui/js/vision/rail.js";
import { GAUGE } from "../app/ui/js/vision/gauge.js";
import { FEED } from "../app/ui/js/vision/feed.js";
import { CAUSE } from "../app/ui/js/vision/cause.js";
import { complete, filmOfAny, isTurf, sameMatch, Watcher } from "../app/ui/js/vision/watcher.js";
import { left } from "../app/ui/js/vision/facts.js";

type C = [number, number, number];
type M = { inks: [C, C]; down: [number, number][][]; len: number; ko?: boolean };
const A: M = { inks: [[204, 85, 32], [114, 30, 181]], down: [[[12, 20], [44, 52]], [[46, 54]], [], [[70, 78]], [[30, 38]], [], [[32, 40], [80, 88]], []], len: 100, ko: true };
const B: M = { inks: [[36, 160, 70], [220, 60, 140]], down: [[], [[20, 28]], [[22, 30]], [], [], [[50, 58]], [], [[52, 60]]], len: 90, ko: true };
/** The same colours as the first one, and other falls. */
const D: M = { ...A, down: [[], [], [[14, 22]], [[16, 24]], [[60, 68]], [], [], [[24, 32]]] };
const ins = (l: [number, number][], t: number) => l.some(([a, b]) => t >= a && t < b), nothing = new Map([GAUGE, FEED, CAUSE].map((a) => [a, new Uint8ClampedArray(a.w * a.h * 4).fill(180)]));

/** Somebody watches: `at(wall)` says which match and which second of it is on the picture, or null for something else. */
function watch(at: (w: number) => { m: M; t: number } | null, end: number, fps = 5) {
  const got: { from: number; to: number; down: number[][][] }[] = [], better: number[] = [], w = new Watcher({ onMatch: (r) => got.push(r), onBetter: (_, i) => better.push(i) }), log: { w: number; t: number | null; again: boolean; still: boolean; rate: number }[] = [];
  for (let i = 0; i < end * fps; i++) {
    const wall = 50 + i / fps, on = at(i / fps), left = on ? Math.round(100 - Math.min(1, on.t / on.m.len) * 100) : 100;
    const strip = on ? draw({ sec: Math.max(0, 299 - Math.floor(on.t) + (on.t === 0 ? 1 : 0)), places: on.m.down.map((l) => (ins(l, on.t) ? "down" : "up") as Place), inks: on.m.inks, counts: [left, 100], seed: Math.floor(i / 2) + 1 }) : draw({ sec: 0, places: Array(8).fill("up"), map: true, seed: i + 1 });
    w.look(wall, (a) => (a === STRIP ? strip : a === RAIL ? drawRail(null, { seed: 3 }) : nothing.get(a)!) as Uint8ClampedArray<ArrayBuffer>);
    log.push({ w: i / fps, t: w.time(wall), again: w.again, still: w.still(wall), rate: w.flow.rate });
  }
  w.close();
  return { got, better, log, w };
}
const falls = (r: { down: number[][][] }) => r.down.map((l) => l.map(([a]) => Math.round(a + 300)));

Deno.test("a stream: two matches with a break in between, each one given when it is over", () => {
  const { got, w } = watch((x) => (x < 3 ? { m: A, t: 0 } : x < 103 ? { m: A, t: x - 3 } : x < 120 ? null : x < 122 ? { m: B, t: 0 } : x < 212 ? { m: B, t: x - 122 } : null), 220);
  assertEquals(got.length, 2);
  assertEquals(got.map(falls), [A.down, B.down].map((d) => d.map((l) => l.map(([a]) => a))));
  // The end was near when the strip went away: nobody waited for long.
  assert_(w.done.length === 2);
  const made = filmOfAny(got[0], { turf: isTurf(got[0]) })!;
  assert_(Math.abs(made.len - 100) < 1.5 && made.film.counts?.[0]?.at(-1)?.[1]! <= 2, JSON.stringify([made.len, made.film.counts?.[0]?.at(-1)]));
});

Deno.test("a knockout whose last points went all at once ends at zero, and a match left on the way does not", () => {
  const raw = { zero: 400, from: -300, to: -60, top: 300, down: Array.from({ length: 8 }, () => []), ready: Array.from({ length: 8 }, () => []), counts: [[[-300, 100], [-62, 3]], [[-300, 100], [-200, 60]]], hold: [[], []], blind: [], ink: [null, null], kind: "rail", art: Array(8).fill(null), eyes: null };
  const end = (o: object) => [0, 1].map((s) => left(filmOfAny({ ...raw, ...o }, { turf: false })!.film, s, 240));
  assertEquals([end({ whole: true }), end({ whole: false }), end({ whole: true, to: -0.5 })], [[0, 60], [3, 60], [3, 60]]);
  assertEquals(end({ whole: true, counts: [[[-300, 100], [-62, 40]], raw.counts[1]] }), [40, 60], "too far from zero");
});
Deno.test("a video: paused, wound back to look again, then ahead; it stays one match, each fall once", () => {
  // Fifty seconds, a pause of twenty, back to 0:35, on to the end.
  const { got, better, log } = watch((x) => ({ m: A, t: x < 55 ? x : x < 75 ? 55 : x < 140 ? 35 + (x - 75) : 100 }), 146);
  assertEquals([got.length, better.length], [1, 0]);
  assertEquals(falls(got[0]), A.down.map((l) => l.map(([a]) => a)));
  assert_(log.filter((l) => l.w > 60 && l.w < 74).every((l) => l.still) && log.filter((l) => l.w > 78 && l.w < 93).every((l) => l.again) && log.filter((l) => l.w > 98 && l.w < 138).every((l) => !l.again && !l.still));
});

Deno.test("a video twice as fast is read at the match's own pace", () => {
  const { got, log } = watch((x) => (x * 2 < 100 ? { m: B, t: x * 2 } : null), 60, 9);
  assertEquals(log.at(300)!.rate, 2);
  falls(got[0]).forEach((l, k) => l.forEach((t, i) => assert_(Math.abs(t - B.down[k][i][0]) <= 1, `${k} ${t}`)));
});

Deno.test("another match in the same colours, straight after a cut: the falls tell", () => {
  const { got } = watch((x) => (x < 60 ? { m: A, t: x } : x < 150 ? { m: D, t: x - 60 } : null), 200);
  assertEquals(got.length, 2);
  assert_(!sameMatch(got[0], got[1]) && sameMatch(got[0], got[0]));
});

Deno.test("the next match comes back at once after a knockout: a second match, not the first one wound back", () => {
  const { got } = watch((x) => (x < 100 ? { m: A, t: x } : x < 107 ? null : x < 109 ? { m: B, t: 0 } : x < 199 ? { m: B, t: x - 109 } : null), 206);
  assertEquals(got.map(falls), [A.down, B.down].map((d) => d.map((l) => l.map(([a]) => a))));
});

Deno.test("the whole stage is looked for while the clock waits and behind the result, and never during the match", () => {
  const said: (string | null)[] = [], w = new Watcher(), m = A;
  for (let i = 0; i < 125 * 5; i++) {
    const wall = 50 + i / 5, x = i / 5, on = x < 4 ? 0 : x < 104 ? x - 4 : null;
    const strip = on === null ? null : draw({ sec: Math.max(0, 299 - Math.floor(on) + (on === 0 ? 1 : 0)), places: m.down.map((l) => (ins(l, on) ? "down" : "up") as Place), inks: m.inks, counts: [Math.round(100 - on), 100], seed: Math.floor(i / 2) + 1 });
    w.look(wall, (a) => (a === STRIP ? strip ?? new Uint8ClampedArray(STRIP.w * STRIP.h * 4).fill(150) : a === RAIL ? drawRail(null, { seed: 3 }) : nothing.get(a)!) as Uint8ClampedArray<ArrayBuffer>);
    said.push(w.wide(wall));
  }
  const at = (x: number) => said[Math.round(x * 5)];
  assertEquals([at(1), at(3), at(6), at(50), at(103), at(110), at(124)], ["start", "start", null, null, null, "end", null]);
  assertEquals([w.done.length, w.latest], [1, 0]);
});

Deno.test("the numbers of the players are those of the match only when it was seen from its start, and most of it", () => {
  const all = { check: { covered: 0.92 } }, some = { check: { covered: 0.5 } }, ranked = { top: 300, kind: "box" };
  assertEquals([complete({ ...ranked, from: -299 }, all), complete({ ...ranked, from: -288 }, all), complete({ ...ranked, from: -299 }, some)], [true, true, false]);
  // Joined two minutes in; a Turf War lasts three minutes.
  assertEquals([complete({ top: 170, kind: "box", from: -170 }, all), complete({ top: 180, kind: null, from: -180 }, all)], [false, true]);
});
