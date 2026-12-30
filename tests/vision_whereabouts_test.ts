import { assert_, assertEquals } from "./_assert.ts";
import { placeFindings, whereabouts } from "../app/ui/js/vision/whereabouts.js";

/** A stage 600 wide, one line of the range is 20. A way given as [second, x, y], kept as SPLATS keeps it. */
const PLAN = { base: [[100, 200], [700, 200]] as [number, number][], line: 20 }, keep = (l: number[][]) => l.flatMap(([t, x, y]) => [t * 10, x * 10, y * 10, 0, 10]);
const film = (down: [number, number][], len = 180) => ({ len, down: [down, [], [], [], [], [], [], []] as [number, number][][] });
const ids = (l: { id: string; good: boolean }[]) => l.map((x) => `${x.id}${x.good ? "+" : ""}`);

Deno.test("where the match was spent, and where each death was", () => {
  // Out from the base in ten seconds to the middle, there for a minute, then in their half until the end.
  const w = whereabouts([keep([[0, 100, 200], [10, 400, 200], [70, 400, 230], [80, 620, 230], [118, 620, 210]]), keep([[128, 100, 200], [138, 380, 200], [178, 380, 260]])], PLAN, film([[118, 126]]), 0);
  assert_(w.mid > 85 && w.away > 32 && w.away < 45 && w.home < 4, JSON.stringify([w.sec, w.home, w.mid, w.away]));
  assertEquals(w.falls.map((f) => [f.t, Math.round(f.p * 100)]), [[118, 87]]);
  assertEquals(w.ways.length, 2);
});

Deno.test("a back line that falls past the middle is told so; one that never does as well; a front line has nothing to hear about it", () => {
  const go = (t: number, x: number) => keep([[t, 100, 200], [t + 8, x, 200], [t + 30, x, 230]]), down: [number, number][] = [[30, 38], [70, 78], [110, 118]], trail = [go(0, 520), go(39, 530), go(79, 300)];
  const w = whereabouts(trail, PLAN, film(down), 0), f = placeFindings(w, "back").find((x) => x.id === "farBack")!;
  assertEquals([f.v, f.good, f.parts.length], [{ n: 2, of: 3 }, false, 2]);
  assert_(!ids(placeFindings(w, "aggro")).includes("farBack"));
  assertEquals(ids(placeFindings(whereabouts([go(0, 300), go(39, 310), go(79, 330)], PLAN, film(down), 0), "back")).filter((x) => x === "backSafe+").length, 1);
});

Deno.test("three deaths in the same place, the same way out each time, and a front line that stays home", () => {
  const down: [number, number][] = [[25, 30], [55, 60], [85, 90], [115, 120], [145, 150]], out = (t: number, x: number, y: number) => keep([[t, 100, 200], [t + 9, 290, 240], [t + 24, x, y]]);
  const w = whereabouts([out(0, 420, 300), out(30, 430, 310), out(60, 425, 290), out(90, 300, 100), out(120, 560, 200), keep([[150, 100, 200], [160, 300, 240], [179, 300, 240]])], PLAN, film(down), 0), l = placeFindings(w, "mid");
  assertEquals([l.find((x) => x.id === "sameSpot")?.v, l.find((x) => x.id === "sameWay")?.v], [{ n: 3, of: 5 }, { n: 5, of: 6 }]);
  const h = whereabouts([keep([[0, 100, 200], [6, 220, 200], [100, 260, 260], [179, 230, 180]])], PLAN, film([]), 0);
  assertEquals([ids(placeFindings(h, "aggro")).includes("homeStay"), ids(placeFindings(h, "back")).includes("homeStay")], [true, false]);
  // Not moving for long, several times: said to all but those who hold from afar.
  const s = whereabouts([keep([[0, 100, 200], [8, 300, 200], [30, 300, 205], [36, 420, 205], [60, 420, 205], [66, 420, 320], [90, 420, 322]])], PLAN, film([], 92), 0);
  assertEquals([ids(placeFindings(s, "support")).includes("still"), ids(placeFindings(s, "back")).includes("still"), s.stays.length], [true, false, 3]);
});

Deno.test("nothing is said where nobody was followed", () => {
  const w = whereabouts(null, PLAN, film([[50, 58]]), 0);
  assertEquals([w.sec, w.falls, placeFindings(w, "back")], [0, [], []]);
});
Deno.test("a place that may be anywhere is not a place: neither time spent there nor a death (1.9.8)", () => {
  const wide = (l: number[][], w: number) => l.flatMap(([t, x, y]) => [t * 10, x * 10, y * 10, 0, w * 10]), go = (w: number) => [wide([[0, 100, 200], [10, 400, 200], [118, 620, 230]], w)];
  const of = (w: number) => { const x = whereabouts(go(w), PLAN, film([[118, 126]]), 0); return [x.sec > 60, x.falls.length]; };
  // Two lines off is good enough for thirds of the stage; four are not, and a death wants more.
  assertEquals([of(10), of(60), of(90)], [[true, 1], [true, 0], [false, 0]]);
});
