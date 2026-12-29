import { assertEquals } from "./_assert.ts";
import { alive, aliveSteps, balance, battles, deathsOf, digest, fights, left, myDeaths, lastPoints, specials, teamwork, thrown, turning, uses, wipes } from "../app/ui/js/vision/facts.js";

/** You are in the second place. */
const film: Parameters<typeof alive>[0] = {
  v: 1, len: 120, who: [1, 0, 2, 3, 4, 5, 6, 7], sure: [true, true],
  down: [[[20, 28], [60, 68]], [[21, 29], [64, 72], [100, 108]], [[62, 70]], [[63, 71]], [[22, 30]], [[90, 98]], [], [[99.5, 107]]],
  ready: [[], [[10, 21], [40, 52], [90, 118]], [], [], [], [], [[55, 61]], []],
  counts: [[[0, 100], [30, 98], [34, 90], [50, 84]], [[0, 100], [64, 98], [66, 90], [70, 74], [73, 64], [76, 55], [80, 40]]],
  hold: [[[30, 50]], [[64, 80]]], blind: [], ink: [[0, 0, 0], [0, 0, 0]], check: { seen: 9, of: 9, off: 0, covered: 1 },
};

Deno.test("film: who stands, step by step", () => {
  assertEquals([alive(film, 0, 0), alive(film, 1, 0), alive(film, 0, 21.5), alive(film, 1, 22)], [4, 4, 2, 3]);
  assertEquals(aliveSteps(film).slice(0, 5), [[0, 4, 4], [20, 3, 4], [21, 2, 4], [22, 2, 3], [28, 3, 3]]);
  assertEquals(alive({ ...film, who: [1, 0, 2, null, 4, 5, 6, 7] }, 0, 0), 3, "a side of three");
  assertEquals([left(film, 0, 0), left(film, 0, 33), left(film, 1, 200)], [100, 98, 40]);
  // A counter that never moved is not kept: it stands at 100 as long as the other one is known (1.9.7).
  assertEquals([left({ ...film, counts: [film.counts![0], null] }, 1, 200), left({ ...film, counts: null }, 1, 200)], [100, null]);
  assertEquals(wipes(film), [{ t: 64, side: 0 }]);
  const b = balance(film);
  assertEquals(b.more + b.even + b.fewer, 120);
  // What nobody saw is neither even nor anything else (1.9.6).
  const part = balance({ ...film, blind: [[0, 18], [21, 22]] });
  assertEquals([b.even - part.even, b.fewer - part.fewer, part.more], [18, 1, b.more]);
});

Deno.test("film: the fights, who won them and who fell first", () => {
  assertEquals(fights(film).map((f) => [f.from, f.to, f.us, f.them, f.result]), [[20, 22, 2, 1, "lost"], [60, 64, 4, 0, "lost"], [90, 90, 0, 1, "won"], [99.5, 100, 1, 1, "even"]]);
});

Deno.test("film: each of your deaths with what stood around it", () => {
  const d = myDeaths(film, 0);
  assertEquals(d.map((x) => [x.t, x.us, x.them, x.first, x.traded, x.special, x.after]), [
    [21, 3, 4, false, true, true, 0], // your special was ready
    [64, 1, 4, false, false, false, 0],
    [100, 4, 3, false, true, true, 0],
  ]);
  assertEquals(d.map((x) => x.theirGain), [0, 43, 0]);
  assertEquals(myDeaths(film, 9), [], "not on the strip");
});

Deno.test("film: specials kept, lost, and the one still there at the end", () => {
  assertEquals(specials(film, 1), { n: 3, lost: 1, held: [12, 28], avg: 20 });
  assertEquals(specials(film, 0), { n: 0, lost: 0, held: [], avg: null });
});

Deno.test("film: the moment the match turned", () => {
  assertEquals(turning(film, "loss"), { t: 64, to: 80, points: 60, side: 1, us: 1, them: 4 });
  assertEquals(turning({ ...film, counts: null }, "loss"), { t: 60, to: 64, points: null, side: 1, us: 0, them: 4 });
  assertEquals(turning(film, "draw"), null);
});

Deno.test("film: a match in a few numbers", () => {
  const d = digest(film, 0, "loss");
  assertEquals([d.deaths, d.out, d.even, d.up, d.first, d.group, d.lost, d.fights, d.wipes], [3, 2, 0, 1, 0, 2, 1, [1, 2, 1], [1, 0]]);
  assertEquals(d.opened, [[2, 0], [2, 1]]);
});

Deno.test("film: any of the eight, from their own side", () => {
  assertEquals(deathsOf(film, 0), myDeaths(film, 0));
  // The first of theirs: 4 of them against 2 of yours when they go down.
  assertEquals(deathsOf(film, 4).map((x) => [x.t, x.us, x.them, x.traded]), [[22, 4, 2, true]]);
  assertEquals(myDeaths(film, 4), [], "one of theirs is not you");
  assertEquals(deathsOf(film, 9), []);
});

Deno.test("film: what a fight was worth, and how long to be complete again", () => {
  const b = battles(film);
  assertEquals(b.map((f) => [f.before, f.after, f.gain]), [[[4, 4], [2, 3], [10, 0]], [[4, 4], [0, 4], [0, 45]], [[4, 4], [4, 3], [0, 0]], [[4, 4], [3, 3], [0, 0]]]);
  assertEquals(b.map((f) => f.regroup), [{ side: 0, sec: 7, more: 0 }, { side: 0, sec: 8, more: 0 }, { side: 1, sec: 8, more: 0 }, null]);
  assertEquals(b.map((f) => [f.ready, f.opener]), [[[1, 0], 0], [[0, 1], 0], [[0, 0], 5], [[1, 0], 7]]);
});

Deno.test("film: specials used, alone or together", () => {
  assertEquals(uses(film).map((u) => [u.t, u.k, u.held, u.mates, u.fight]), [[52, 1, 12, 0, "lost"], [61, 6, 6, 0, "won"], [118, 1, 28, 0, null]]);
  const both = { ...film, ready: [[[40, 50]], [[10, 21], [40, 52], [90, 118]], [], [], [], [], [[55, 61]], []] as [number, number][][] };
  assertEquals(uses(both).map((u) => u.mates), [1, 1, 0, 0]);
  const [us, them] = teamwork(film);
  assertEquals([us.adv, us.regroup, us.more, us.solo, us.duo, us.lost, us.late], [[0, 0], [15, 2], 0, [2, 0], [0, 0], [1, 3], [4, 7]]);
  assertEquals([them.adv, them.regroup, them.solo, them.lost, them.late], [[1, 1], [8, 1], [1, 1], [0, 1], [0, 3]]);
});

Deno.test("film: the eight in the digest", () => {
  const d = digest(film, 0, "loss");
  assertEquals(d.list, [[21, 3, 4, 2 | 4], [64, 1, 4, 0], [100, 4, 3, 2 | 4]]);
  assertEquals(d.seats.map((s) => s.ord), [1, 0, 2, 3, 4, 5, 6, 7]);
  assertEquals([d.seats[1].deaths, d.seats[1].lost, d.seats[1].specials, d.seats[1].held], [3, 1, 3, 40]);
});

Deno.test("a special goes down with its player when the icon turns black at once; thrown just before, it was used", () => {
  const f = { ...film, len: 100, down: [[[20, 28], [50.4, 58], [80.8, 88]], [], [], [], [], [], [], []], ready: [[[10, 20.2], [40, 50.1], [70, 80.1]], [], [], [], [], [], [], []] } as typeof film;
  assertEquals([thrown(f, 0), thrown(f, 0, 45), thrown({ ...f, len: 50.3 }, 0)], [1, 0, 0]);
  assertEquals([specials(f, 0).lost, specials(f, 0).held.length, uses(f).filter((u) => u.k === 0).length], [2, 1, 1]);
});

Deno.test("the last points come with the whistle: the counters are settled by who won (1.9.8)", () => {
  // Clear already, whoever won; nobody said who did.
  assertEquals([lastPoints([18, 42], 0, "zones"), lastPoints([42, 18], 1, "clams"), lastPoints([42, 18], null, "zones")], [[18, 42], [42, 18], [42, 18]]);
  // In overtime they have just passed in front: by one point.
  assertEquals([lastPoints([18, 18], 0, "zones"), lastPoints([25, 40], 1, "tower"), lastPoints([61, 60], 0, "rainmaker")], [[17, 18], [25, 24], [59, 60]]);
  // A basket brings many at once: nobody knows how many.
  assertEquals([lastPoints([100, 100], 0, "clams"), lastPoints([30, 55], 1, null)], [[null, null], [null, null]]);
  // All of the bar for them, and nearly there on the counter: a knockout.
  assertEquals([lastPoints([12, 60], 0, "zones", true), lastPoints([100, 6], 1, "clams", true), lastPoints([70, 100], 0, "tower", true)], [[0, 60], [100, 0], [70, 100]]);
  assertEquals(lastPoints([null, 40], 0, "zones"), [null, 40]);
});
