// The opened map (1.9.8): the plan laid over it, the mates it points at, the marks of both teams and the crosses where somebody fell, then who was where all along a match.
import { assert_ as assert, assertEquals } from "./_assert.ts";
import { type Ink, type Lay, layOf, onPicture, openedMap, plan, type Shown } from "./map_draw.ts";
import { boxOf, chosenOn, layPlan, marksOn, matesOn, shapeOf, stillLaid, toPlan, viewOf } from "../app/ui/js/vision/open_map.js";
import { Sightings, spotsOf } from "../app/ui/js/vision/sightings.js";

const INKS: [Ink, Ink] = [[240, 110, 30], [60, 80, 240]], P = plan(3, "zones"), S = shapeOf(3, P.shapes, P.info, P.base), LAY = layOf(P, 18, 0.95, 640, 372);
const near = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const MATES: Shown[] = [{ x: 230, y: 330, side: 0, mate: 0 }, { x: 400, y: 280, side: 0, mate: 1 }, { x: 440, y: 320, side: 0, mate: 2 }];

Deno.test("the plan is laid over the opened map, whatever its stage and however it is turned", async () => {
  const all = [3, 11, 16].map((no) => plan(no, "zones")), shapes = all.map((p) => shapeOf(p.no, p.shapes, p.info, p.base));
  for (const [i, lay] of [LAY, layOf(all[1], -14, 0.8, 620, 380), layOf(all[2], 33, 0.78, 660, 360)].entries()) {
    const fit = await layPlan(openedMap(all[i], lay, INKS, [], { seed: i + 1 }), "own", shapes);
    assertEquals(fit?.no, all[i].no);
    const [x, y, w, h] = all[i].info.box, off = [[0.2, 0.3], [0.8, 0.3], [0.5, 0.8]].map(([u, v]) => near(onPicture(lay, x + u * w, y + v * h), onPicture(fit!.lay as Lay, x + u * w, y + v * h)));
    assert(Math.max(...off) < 5, `stage ${all[i].no}: ${off.map((v) => v.toFixed(1))}`);
  }
});

Deno.test("a player's start is always on the left of their own map: the plan is turned to it", async () => {
  // The same picture, for whoever starts on the other side.
  const fit = await layPlan(openedMap(P, LAY, INKS, []), "own", [shapeOf(3, P.shapes, P.info, [P.base[1], P.base[0]])]);
  assert(near(toPlan(fit!.lay, ...onPicture(LAY, ...P.base[0])), P.base[1]) < 14);
});

Deno.test("cards in front of a blur are no map of any stage, and the plan is known to have moved", async () => {
  const none = openedMap({ ...P, shapes: { f: "M0 0h1v1z" } }, LAY, INKS, []);
  assertEquals(await layPlan(none, "own", [S]), null);
  const px = openedMap(P, LAY, INKS, MATES), fit = (await layPlan(px, "own", [S]))!;
  assert(stillLaid(px, fit, S) > 0.9 * fit.lines);
  assert(stillLaid(openedMap(P, layOf(P, 18, 0.95, 652, 366), INKS, MATES), fit, S) < 0.5 * fit.lines);
});

Deno.test("mates, opponents and crosses are found where they are on the map", async () => {
  const shown: Shown[] = [...MATES, { x: 560, y: 300, side: 1 }, { x: 330, y: 330, side: 0, down: true }, { x: 520, y: 260, side: 1, down: true }], px = openedMap(P, LAY, INKS, shown), fit = (await layPlan(px, "own", [S]))!, view = viewOf(px, "own", boxOf(fit, S));
  const mates = matesOn(view), marks = marksOn(view, INKS);
  MATES.forEach((m, i) => assert(mates[i] && near([mates[i]!.x, mates[i]!.y], onPicture(LAY, m.x, m.y)) < 5, `mate ${i}: ${JSON.stringify(mates[i])}`));
  for (const m of shown.slice(3)) assert(marks.some((k) => k.side === m.side && k.down === !!m.down && near([k.x, k.y], onPicture(LAY, m.x, m.y)) < 5), JSON.stringify(m));
});

Deno.test("the mate they are about to jump to is told by the edge of a card, whatever the inks are", () => {
  // Orange ink all over the stage, and a card without an edge in front of it.
  for (const chosen of [null, 0, 1, 2] as const) assertEquals(chosenOn(openedMap(P, LAY, INKS, MATES, { chosen, seed: 2 })), chosen);
});

/** A minute of a match: who is down when, and the map open at two moments. */
const film = { len: 60, down: [[[20, 28]], [], [[21, 29]], [], [], [[18, 26]], [], []] as [number, number][][], ink: INKS };

Deno.test("who was where, from the pictures: the crosses go to whoever was down for that long, the mates to their cards", async () => {
  const s = new Sightings({ film, place: 0, shape: S }), fall: Shown = { x: 330, y: 330, side: 0, down: true }, other: Shown = { x: 520, y: 260, side: 1, down: true }, mate: Shown = { x: 400, y: 280, side: 0, down: true };
  // The player opens the map right after their fall. A cross stays for six seconds and a half: the one of the opponent who fell before them goes first.
  for (let t = 20.5; t < 28; t += 0.75) {
    const shown: Shown[] = [{ ...MATES[0], x: 230 + (t - 20) * 5 }, MATES[2], ...(t < 26.4 ? [fall] : []), ...(t < 24.4 ? [other] : []), ...(t > 21 ? [mate] : [{ ...mate, down: false, mate: 1 as const }])];
    assertEquals(await s.see(openedMap(P, LAY, INKS, shown), t), true);
  }
  // Nothing but the match: no map.
  assertEquals(await s.see(new Uint8ClampedArray(1280 * 720 * 4).fill(90), 40), false);
  const r = s.end(), by = (k: number) => r.falls.find((f) => f.k === k);
  assertEquals(r.falls.map((f) => [f.k, f.t]).sort(), [[0, 20], [2, 21], [5, 18]]);
  assert(near([by(0)!.x, by(0)!.y], [330, 330]) < 6 && near([by(5)!.x, by(5)!.y], [520, 260]) < 6 && near([by(2)!.x, by(2)!.y], [400, 280]) < 6);
  // The cards are left, up, right: the places without the player's own, in order.
  assertEquals([...r.mates.keys()], [1, 2, 3]);
  assertEquals(r.mates.get(2)!.map((p) => p.t), [20.5]);
  const one = r.mates.get(1)!;
  assert(one.length > 7 && one.every((p) => near([p.x, p.y], [230 + (p.t - 20) * 5, 330]) < 10), JSON.stringify(one.map((p) => [p.t, Math.round(p.x), Math.round(p.y)])));
});

Deno.test("nobody is put where nothing says it is them: two who fell together, a mark seen once and badly, a sign of the stage", () => {
  const at = (t: number, marks: [number, number, 0 | 1, boolean][], mates: ([number, number, number] | null)[] = [null, null, null]) => ({ t, kind: "own" as const, marks: marks.map(([x, y, side, down]) => ({ t, x, y, side, down })), mates: mates.map((m) => m && ({ t, x: m[0], y: m[1], clear: m[2] })) });
  const of = (down: [number, number][][], looks: ReturnType<typeof at>[]) => {
    const s = new Sightings({ film: { len: 60, down, ink: INKS }, place: 0, shape: S });
    s.looks = looks;
    return s.end();
  }, none: [number, number][][] = Array.from({ length: 8 }, () => []);
  // Two mates down at the very same time, one cross: it may be either.
  const both = none.map((l, k) => (k === 1 || k === 2 ? [[20, 28]] as [number, number][] : l)), one = [21, 22, 23, 24].map((t) => at(t, [[300, 300, 0, true]]));
  assertEquals(of(both, one).falls, []);
  // One of them came back while the map was open, and the cross stayed.
  assertEquals(of(both.map((l, k) => (k === 1 ? [[20, 22.5]] : l)), one).falls.map((f) => [f.k, f.t, f.x]), [[2, 20, 300]]);
  // Nobody of that side was down: a sign of the stage, or a fall the strip did not show.
  assertEquals(of(none, one).falls, []);
  // The same place at two openings, for two falls.
  assertEquals(of(none.map((l, k) => (k === 5 ? [[10, 18], [40, 48]] as [number, number][] : l)), [11, 12, 13, 41, 42, 43].map((t) => at(t, [[t < 20 ? 300 : 500, 300, 1, true]]))).falls.map((f) => [f.k, f.t, f.x]), [[5, 10, 300], [5, 40, 500]]);
  // A mate seen badly counts when the next picture says the same; one that is down has no place of their own.
  const m = of(none.map((l, k) => (k === 3 ? [[30, 38]] as [number, number][] : l)), [at(31, [], [[200, 300, 110], null, [500, 300, 200]]), at(31.7, [], [[215, 300, 105], null, [500, 300, 200]]), at(32.4, [], [[430, 200, 112], [350, 280, 190], null])]);
  assertEquals([...m.mates].map(([k, l]) => [k, l.map((p) => p.x)]), [[1, [200, 215]], [2, [350]]]);
  // Whoever is about to jump: to the one they chose, or to any of those the map shows.
  const s = new Sightings({ film: { len: 60, down: none, ink: INKS }, place: 0, shape: S }), all: [number, number, number][] = [[200, 300, 180], [350, 280, 190], [500, 300, 200]];
  s.looks = [at(10, [], all), { ...at(10.5, [], all), chosen: 2 as const }, at(30, [], all)];
  assertEquals(s.end().seats.map((x) => [x.t, x.sure, x.places.map((p) => p.x)]), [[10, false, [200, 350, 500]], [10.5, true, [500]], [30, false, [200, 350, 500]]]);
  // An opponent on the map twice in a row, one that shows up once, and the player themself among their own.
  const f = of(none, [at(10, [[500, 280, 1, false], [600, 200, 1, false], [250, 300, 0, false]]), at(10.6, [[512, 280, 1, false], [262, 300, 0, false]])]);
  assertEquals([f.some.map((p) => [p.x, p.side]), f.me.map((p) => p.x)], [[[500, 1], [512, 1]], [250, 262]]);
  // As it is kept, by player: the place 2 is the player 6.
  assertEquals(spotsOf(m, [4, 5, 6, 7, 0, 1, 2, 3]), [[310, 5, 2000, 3000, 0], [317, 5, 2150, 3000, 0], [324, 6, 3500, 2800, 0]]);
  assertEquals(spotsOf(f, [0, 1, 2, 3, 4, 5, 6, 7]), [[100, -2, 5000, 2800, 0], [106, -2, 5120, 2800, 0]]);
  // Whose map it is is not known, or it is the one of whoever comments: everybody is on it, without a name.
  const c = new Sightings({ film: { len: 60, down: none, ink: INKS }, place: null, shape: S });
  c.looks = [at(10, [[500, 280, 1, false]], all), { ...at(10.6, [[510, 280, 1, false]], all) }];
  assertEquals([c.end().some.map((p) => [p.side, p.x]), c.end().mates.size], [[[0, 200], [0, 350], [0, 500], [0, 200], [0, 350], [0, 500], [1, 500], [1, 510]], 0]);
});

Deno.test("a cast that keeps the map open for minutes: every fall has its cross, and it takes no time (1.9.8)", () => {
  let seed = 7;
  const r = () => (seed = seed * 48271 % 2147483647) / 2147483647;
  // Somebody falls every few seconds, all along two minutes; a cross stays for six seconds and a half.
  const down: [number, number][][] = Array.from({ length: 8 }, (_, k) => Array.from({ length: 6 }, (_, i) => 101 + k * 1.3 + i * (17 + (k % 3)) + r()).map((a) => [a, a + 8.5]));
  const falls = down.flatMap((l, k) => l.map(([a]) => ({ k, a, x: 150 + r() * 500, y: 200 + r() * 200 })));
  const looks = Array.from({ length: 260 }, (_, i) => 100 + i * 0.45).map((t) => ({ t, kind: "cast" as const, mates: [], marks: falls.filter((f) => t > f.a + 0.2 && t < f.a + 6.5).map((f) => ({ t, x: f.x + r() * 2, y: f.y + r() * 2, side: (f.k > 3 ? 1 : 0) as 0 | 1, down: true })) }));
  const s = new Sightings({ film: { len: 230, down, ink: INKS }, place: null, shape: S });
  s.looks = looks;
  const from = performance.now(), got = s.falls(), took = performance.now() - from, right = got.filter((g) => falls.some((f) => f.k === g.k && Math.abs(f.a - g.t) < 0.01 && Math.hypot(f.x - g.x, f.y - g.y) < 4));
  assertEquals(right.length, got.length, "each cross is theirs");
  assert(got.length > falls.length * 0.85, `${got.length} of ${falls.length}`);
  assert(took < 1500, `${Math.round(took)} ms`);
});
