// Who is down while the map hides the strip (1.9.8): the cards crossed out, whose map it is, and the falls nobody saw before.
import { assert_ as assert, assertEquals } from "./_assert.ts";
import { type Ink, layOf, openedMap, plan } from "./map_draw.ts";
import { crossedOn, type Look, whoseMap, woven } from "../app/ui/js/vision/crossed.js";
import { finish } from "../app/ui/js/vision/track.js";

const INKS: [Ink, Ink] = [[240, 110, 30], [60, 80, 240]], P = plan(3, "zones"), LAY = layOf(P, 18, 0.95, 640, 372), NO = [false, false, false, false];

Deno.test("the cards crossed out on the opened map say who is down, on both sides", () => {
  const of = (own: boolean[], them: boolean[]) => crossedOn(openedMap(P, LAY, INKS, [], { struck: [...own, ...them] }), INKS);
  assertEquals(of(NO, NO), { own: NO, them: NO, cast: false });
  for (const own of [[false, false, false, true], [true, false, true, true], [false, true, false, false]]) for (const them of [NO, [false, true, false, true]]) assertEquals(of(own, them), { own, them, cast: false });
  assertEquals(crossedOn(new Uint8ClampedArray(1280 * 720 * 4).fill(120), INKS), null, "no map");
  // The one of a cast, with half of them down; with four of its cards under something else, nobody knows: it is no player's map.
  const cast = openedMap(P, LAY, INKS, [], { kind: "cast", struck: [true, true, true, false, false, true, false, false] });
  assertEquals(crossedOn(cast, INKS), { own: [true, true, true, false], them: [false, true, false, false], cast: true });
  const hid = openedMap(P, LAY, INKS, [], { kind: "cast" });
  for (const i of [0, 1, 4]) for (let y = 190 + 80 * (i % 4); y < 270 + 80 * (i % 4); y++) for (let x = i > 3 ? 900 : 0; x < (i > 3 ? 1280 : 380); x++) hid.fill(150, (y * 1280 + x) * 4, (y * 1280 + x) * 4 + 3);
  assertEquals(crossedOn(hid, INKS), null);
});

const row = (t: number, down: number[]) => ({ t, dead: [0, 1, 2, 3, 4, 5, 6, 7].map((k) => (down.includes(k) ? 1 : -0.5)), ink: Array(8).fill([200, 80, 40]), tip: Array(8).fill([200, 80, 40]), top: Array(8).fill([200, 80, 40]), n: [-1, -1], sure: [0, 0], hold: [null, null], bear: null, at: null });
/** The cards of the player at the place 2: 0, 1, 3, then theirs. */
const look = (t: number, own: number[], them: number[] = []): Look => ({ t, own: [0, 1, 3, 2].map((k) => own.includes(k)), them: [4, 5, 6, 7].map((k) => them.includes(k)), cast: false });

Deno.test("whose map it is comes from what the strip says just before and just after", () => {
  const rows = [row(10, [2]), row(14, [0]), row(30, [2, 5]), row(34, [])];
  assertEquals(whoseMap(rows, [look(10.5, [2]), look(13.5, [0]), look(30.5, [2], [5]), look(33.5, [])]), 2);
  // Nobody down: it may be anybody's.
  assertEquals(whoseMap([row(10, []), row(14, [])], [look(10.5, []), look(13.5, [])]), null);
  const w = woven([row(10, []), row(14, [])], [look(12, [2], [6])]);
  assertEquals(w.map((r) => r.dead.map((d) => (d === null ? "?" : d > 0.45 ? "x" : ".")).join("")), ["........", "????..x.", "........"]);
});

Deno.test("a fall that begins and ends behind the map is one all the same, and one that begins there has its time", () => {
  const up = (from: number, to: number, down: number[] = []) => Array.from({ length: Math.round((to - from) * 2) }, (_, i) => row(from + i / 2, down)), looks = (from: number, to: number, own: number[], them: number[]) => Array.from({ length: Math.round((to - from) / 0.4) }, (_, i) => look(from + i * 0.4, own, them));
  const m = { zero: 300, top: 300, art: Array(8).fill({ n: 0 }), votes: {}, mode: null, rows: [...up(0, 20), ...up(20, 21, [2]), ...up(28.5, 40), /* off the stage at 40: the map comes at once */ ...up(44, 60), ...up(66, 80, [5]), ...up(80, 100)],
    mapped: [...looks(21, 28.4, [2], []), ...looks(40.2, 43.8, [2], []), ...looks(60, 62, [], []), ...looks(62, 66, [], [5])] };
  // deno-lint-ignore no-explicit-any
  const down = finish(m as any).down.map((l: [number, number][]) => l.map(([a, b]) => [Math.round(a + 300), Math.round(b + 300)]));
  assertEquals(down[2], [[20, 28], [40, 44]]);
  assertEquals([down[5].length, down[5][0][0], down[5][0][1]], [1, 62, 80]);
  assertEquals([0, 1, 3, 4, 6, 7].map((k) => down[k].length), [0, 0, 0, 0, 0, 0]);
  assert(finish({ ...m, mapped: undefined } as never).down[2].length === 1, "without the map it was not seen");
});

Deno.test("the opened map says whose eyes these are, better than the gauge", async () => {
  const { filmOfAny } = await import("../app/ui/js/vision/watcher.js"), up = (from: number, to: number, down: number[] = []) => Array.from({ length: Math.round((to - from) * 2) }, (_, i) => row(from + i / 2, down));
  // deno-lint-ignore no-explicit-any
  const m: any = { zero: 300, top: 300, art: Array(8).fill({ n: 0 }), votes: {}, mode: null, rows: [...up(0, 20), ...up(20, 21, [2]), ...up(28.5, 60), ...up(60, 61, [2]), ...up(68.5, 100)], mapped: [21.4, 27.9, 61.4, 67.9].map((t) => look(t, [2])) };
  assertEquals(filmOfAny({ ...finish(m), causes: [] }, { turf: false, art: new Map() })?.who, 2);
});
