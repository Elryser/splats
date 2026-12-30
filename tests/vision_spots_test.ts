// Where each of the eight is at one moment (1.9.8): the way of whoever films when it is known well enough, what the opened map showed of the others, and nobody where nobody knows.
import { assertEquals } from "./_assert.ts";
import { Spots } from "../app/ui/js/vision/spots.js";

const WHO = [0, 1, 2, 3, 4, 5, 6, 7], LINE = 20, BASE: [number, number][] = [[100, 300], [700, 300]];
const film = (down: Record<number, [number, number][]> = {}, eyes: { kills: [number, number][] } | null = null) => ({ len: 120, who: WHO, down: WHO.map((k) => down[k] ?? []), eyes });
/** A way from (200, 300) at 10 s to (300, 300) at 20 s, `wide` units off. */
const way = (wide: number) => [[100, 2000, 3000, 0, wide * 10, 200, 3000, 3000, 0, wide * 10]];
const xy = (p: { x: number; y: number } | null) => p && [Math.round(p.x), Math.round(p.y)];

Deno.test("whoever films is on their way as long as it is known well enough", () => {
  const at = (wide: number) => new Spots({ film: film(), trails: { 0: way(wide) }, line: LINE, base: BASE }).at(0, 15);
  assertEquals([xy(at(10)), at(10)?.sure, at(10)?.wide], [[250, 300], true, undefined]);
  // Two lines off, or three and a half: somewhere around there, and how far around; more than that says nothing.
  assertEquals([xy(at(40)), at(40)?.sure, at(40)?.wide], [[250, 300], false, 40]);
  assertEquals([at(70)?.sure, at(70)?.wide], [false, 70]);
  assertEquals(at(80), null);
  // The whole way as it is drawn: only the parts that are known.
  const parts = [[...way(10)[0], 300, 4000, 3000, 0, 900, 400, 5000, 3000, 0, 100, 500, 5200, 3000, 0, 100]];
  assertEquals(new Spots({ film: film(), trails: { 0: parts }, line: LINE, base: BASE }).paths(0), [[[200, 300], [300, 300]], [[500, 300], [520, 300]]]);
});

Deno.test("the others are where the opened map showed them, for a while, and where they fell", () => {
  const s = new Spots({ film: film({ 5: [[31, 39]] }), trails: { s0: [[200, 2, 4000, 2500, 0], [210, 2, 4400, 2500, 0], [300, 5, 5000, 2000, 0], [310, 5, 5200, 2000, 1]] }, line: LINE, base: BASE });
  assertEquals([s.at(2, 19), xy(s.at(2, 20.5)), xy(s.at(2, 23)), s.at(2, 23)?.sure, s.at(2, 30)?.sure, s.at(2, 60)], [null, [420, 250], [440, 250], true, false, null]);
  assertEquals([xy(s.at(5, 33)), s.at(5, 33)?.down, s.at(5, 40)], [[520, 200], true, null]);
  // From the other side of the map everything is turned.
  assertEquals(xy(new Spots({ film: film(), trails: { s0: [[200, 2, 4000, 2500, 0]] }, line: LINE, base: BASE, ours: 1 }).at(2, 20)), [400, 350]);
});

Deno.test("a fall nobody saw on the map is somewhere in front of whoever did it: about there, never for sure", () => {
  const kills = { kills: [[15, 6]] as [number, number][] }, s = new Spots({ film: film({ 6: [[15.2, 23]] }, kills), trails: { 0: way(10) }, line: LINE, base: BASE, me: 0, reach: () => 50 }), p = s.at(6, 17);
  assertEquals([xy(p), p?.down, p?.sure], [[285, 300], true, false]);
  // Where the filmer was is not known well: neither is the other.
  assertEquals(new Spots({ film: film({ 6: [[15.2, 23]] }, kills), trails: { 0: way(40) }, line: LINE, base: BASE, me: 0, reach: () => 50 }).at(6, 17), null);
  // Seen on the map: that is where it was.
  assertEquals(xy(new Spots({ film: film({ 6: [[15.2, 23]] }, kills), trails: { 0: way(10), s0: [[152, 6, 3300, 3100, 1]] }, line: LINE, base: BASE, me: 0, reach: () => 50 }).at(6, 17)), [330, 310]);
});

Deno.test("who is around whoever is followed, from where they look", () => {
  // The player walks to the right of the plan: down is their right hand.
  const s0 = [[148, 4, 2900, 3000, 0], [148, 5, 2500, 3900, 0], [148, 6, 2120, 2990, 0], [60, 7, 2500, 2000, 0], [149, -2, 2500, 2200, 0], [149, -1, 2600, 3000, 0]], s = new Spots({ film: film(), trails: { 0: way(10), s0 }, line: LINE, base: BASE, reach: (k) => (k === 5 ? 120 : 60) });
  assertEquals(s.around(0, 15)?.map((x) => [x.k, x.way, x.far]), [[6, "behind", "close"], [4, "ahead", "close"], [null, "left", "away"], [5, "right", "reach"]]);
  // About two lines off is still good enough to say it; more than three are not.
  const about = (wide: number) => new Spots({ film: film(), trails: { 0: way(wide), s0 }, line: LINE, base: BASE, reach: (k) => (k === 5 ? 120 : 60) }).around(0, 15);
  assertEquals([about(45)?.length, about(65)], [4, null]);
  // Nobody knows where they are themself, or they are down: nothing to say.
  assertEquals([s.around(1, 15), new Spots({ film: film({ 0: [[14, 20]] }), trails: { 0: way(10), s0 }, line: LINE, base: BASE }).around(0, 15)], [null, null]);
});

Deno.test("somebody the map showed and nobody could name is there for a moment, on their side", () => {
  const s = new Spots({ film: film(), trails: { s0: [[200, -2, 5000, 2500, 0], [204, -2, 5100, 2500, 0], [204, -2, 6000, 3000, 0]] }, line: LINE, base: BASE });
  assertEquals([s.strangers(19), s.strangers(20.5).map((p) => [p.x, p.y, p.side]), s.strangers(30)], [[], [[510, 250, 1], [600, 300, 1]], []]);
});


Deno.test("while the match goes on, the way of whoever is followed is read a moment after the picture: they stay on the plan, and so does who is around them (1.9.8)", () => {
  // Their way is known up to 20.0, and the match is at 20.4.
  const now = { ...film(), len: 20.4 }, s = new Spots({ film: now, trails: { 0: way(10), s0: [[195, 5, 3300, 3000, 0]] }, line: LINE, base: BASE });
  assertEquals([xy(s.at(0, 20.4)), s.at(0, 20.4)?.sure, s.at(0, 20.4)?.down], [[300, 300], true, false]);
  assertEquals(s.around(0, 20.4)?.map((x) => [x.k, x.way]), [[5, "ahead"]]);
  assertEquals(s.at(0, 21.6), null, "after a while nobody knows");
  // Shown half a second late, they go on without a stop between two readings.
  assertEquals([20.3, 20.4, 20.45].map((t) => xy(s.live(0, t, 0))![0]), [298, 299, 300]);
  // Whoever is down now is so until the film ends: at its last second as well.
  const down = new Spots({ film: { ...film({ 0: [[18, 20.4]], 5: [[19, 20.4]] }), len: 20.4 }, trails: { 0: way(10), s0: [[190, 5, 3300, 3000, 1]] }, line: LINE, base: BASE });
  assertEquals([0, 5].map((k) => [xy(down.live(k, 20.6, 0)), down.live(k, 20.6, 0)?.down]), [[[278, 300], true], [[330, 300], true]]);
  // Between two parts of the way, the thread is broken for an instant only.
  const two = new Spots({ film: film(), trails: { 0: [...way(10), [207, 3100, 3000, 0, 100, 300, 4000, 3000, 0, 100]] }, line: LINE, base: BASE });
  assertEquals([xy(two.at(0, 20.4)), xy(two.at(0, 20.7))], [[300, 300], [310, 300]]);
});
