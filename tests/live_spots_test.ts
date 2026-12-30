// Where everybody is while a match is being watched (1.9.8): little by little, from the opened map and from the steps of whoever is followed.
import { assert_ as assert, assertEquals } from "./_assert.ts";
import { type Ink, layOf, openedMap, plan, type Shown } from "./map_draw.ts";
import { LiveSpots } from "../app/ui/js/vision/live_spots.js";
import { shapeOf } from "../app/ui/js/vision/open_map.js";
import { Spots } from "../app/ui/js/vision/spots.js";

const INKS: [Ink, Ink] = [[240, 110, 30], [60, 80, 240]], P = plan(3, "zones"), LAY = layOf(P, 18, 0.95, 640, 372), PLAN = { no: 3, rule: "zones", info: P.info, shapes: P.shapes }, MATES: Shown[] = [{ x: 230, y: 330, side: 0, mate: 0 }, { x: 400, y: 280, side: 0, mate: 1 }, { x: 440, y: 320, side: 0, mate: 2 }];
const film = (len: number, down: Record<number, [number, number][]> = {}) => ({ len, who: [0, 1, 2, 3, 4, 5, 6, 7], down: Array.from({ length: 8 }, (_, k) => down[k] ?? []), ink: INKS });
const near = (p: { x: number; y: number } | null | undefined, x: number, y: number, far = 12) => !!p && Math.hypot(p.x - x, p.y - y) < far;
const spots = (l: LiveSpots, f: ReturnType<typeof film>) => new Spots({ film: f, trails: l.trails(), line: P.info.line, base: P.base });

Deno.test("the stage of a stream is told by its opened map, and whoever is on it is there from the first picture", async () => {
  const l = new LiveSpots(), all = () => Promise.resolve([3, 11, 16].map((no) => plan(no, "zones")).map((p) => shapeOf(p.no, p.shapes, p.info, p.base))), f = film(40, { 5: [[36, 40]] });
  l.update(f, null);
  const px = openedMap(P, LAY, INKS, [...MATES, { x: 520, y: 260, side: 1, down: true }, { x: 560, y: 300, side: 1 }]);
  assertEquals([await l.open(px, 38), l.trails()], [false, {}], "no plan yet");
  // The first picture shows it half open: the one that came while it was looked at says it.
  const half = openedMap({ ...P, shapes: { f: "M0 0h1v1z" } }, LAY, INKS, []), two = [l.stage(half, all), l.stage(px, all)];
  assertEquals(await Promise.all(two), [3, null]);
  assertEquals(await l.stage(half, all), null);
  l.on(PLAN);
  for (const t of [38, 38.5, 39]) assertEquals(await l.open(px, t), true);
  // Nobody knows whose map it is: the mates are there without a name, the one who fell has theirs.
  const s = spots(l, f), some = s.strangers(39.2);
  assert(near(s.at(5, 39), 520, 260) && s.at(5, 39)!.down);
  assertEquals(some.map((p) => p.side).sort(), [0, 0, 0, 1]);
  // Once it is known, the same looks tell who they are.
  l.update(f, 2);
  const named = spots(l, f);
  assert(near(named.at(0, 39.2), 230, 330) && near(named.at(1, 39.2), 400, 280) && near(named.at(3, 39.2), 440, 320));
  assertEquals(named.strangers(39.2).map((p) => p.side), [1]);
});

Deno.test("the map is mostly opened by whoever has just fallen, with a mate down as well: two of its four cards are crossed out, and it says as much (1.9.8)", async () => {
  const all = () => Promise.resolve([3, 11, 16].map((no) => plan(no, "zones")).map((p) => shapeOf(p.no, p.shapes, p.info, p.base))), f = film(40, { 0: [[36, 40]], 1: [[34, 40]] }), l = new LiveSpots();
  l.update(f, 0);
  const own = openedMap(P, LAY, INKS, [MATES[1], MATES[2], { x: 520, y: 260, side: 0, down: true }], { struck: [true, false, false, true] });
  assertEquals(await l.stage(own, all), 3);
  l.on(PLAN);
  for (const t of [38, 38.5, 39]) assertEquals(await l.open(own, t), true);
  const s = spots(l, f);
  assert(near(s.at(2, 39.2), 400, 280) && near(s.at(3, 39.2), 440, 320), JSON.stringify([s.at(2, 39.2), s.at(3, 39.2)]));
  // It is open for less than a second: what comes while the first picture is worked out is not lost, the last one shows the most.
  const quick = new LiveSpots();
  quick.update(f, 0);
  quick.on(PLAN);
  const bare = openedMap(P, LAY, INKS, [], { struck: [true, false, false, true] });
  assertEquals(await Promise.all([quick.open(bare, 38), quick.open(bare, 38.3), quick.open(own, 38.6)]), [true, false, false]);
  assertEquals(quick.sight!.looks.map((x) => x.t), [38, 38.6]);
  assert(near(spots(quick, f).at(2, 38.8), 400, 280));
  // The same for a cast, with three of the eight down.
  const cast = new LiveSpots();
  cast.update(f, null);
  assertEquals(await cast.stage(openedMap(P, LAY, INKS, MATES, { kind: "cast", struck: [true, false, true, false, false, true, false, false] }), all), 3);
});

Deno.test("whoever is followed goes on between two maps, and is where the cross says once they fell", async () => {
  const l = new LiveSpots();
  l.update(film(10), 0);
  l.on(PLAN);
  // Straight ahead from the base for eight seconds, ten steps a second.
  for (let t = 0.1; t < 8; t += 0.1) l.step({ t, dt: 0.1, turn: 0, right: 0, ahead: 0.6, from: 0.2, tilt: 0.2, sure: 0.9, ways: null });
  const before = spots(l, film(10)).at(0, 2);
  assert(before && before.x > P.base[0][0] + 20, JSON.stringify(before));
  // Nothing says which way they really went: after a while it is only about there, and the circle says so.
  const late = spots(l, film(10)).at(0, 7.5);
  assert(!late || (!late.sure && late.wide! > 2.4 * P.info.line), JSON.stringify(late));
  // The map opens: the last steps were none. Then they fall, and the map says where.
  l.hidden(8.2);
  assert(l.steps.at(-1)!.t < 7.6);
  const f = film(14, { 0: [[8, 14]] });
  l.update(f, 0);
  const px = openedMap(P, LAY, INKS, [...MATES, { x: 330, y: 330, side: 0, down: true }]);
  for (const t of [9, 9.5, 10]) await l.open(px, t);
  const after = spots(l, f);
  assert(near(after.at(0, 10), 330, 330) && after.at(0, 10)!.down);
  // The clock was hidden from there on, and came back with the next picture.
  l.step({ t: 14.2, dt: 0.1, turn: 0, right: 0, ahead: 0.6, from: 0.2, tilt: 0.2, sure: 0.9, ways: null });
  assertEquals(l.veils, [8.2, 14.2]);
  assert(near(after.at(0, 7.4), 320, 325, 45), JSON.stringify(after.at(0, 7.4)));
});
