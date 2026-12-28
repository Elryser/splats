// The way of a player on the plan (1.9.6): from steps with their mistakes back to where they were, on a real plan.
import { assert_ as assert, assertEquals } from "./_assert.ts";
import { compass, groundOf, legsOf, onTrail, packed, strokes, trailOf, wayBetween } from "../app/ui/js/vision/trail.js";
import { EYE, type Step } from "../app/ui/js/vision/steps.js";

const dir = new URL("../app/ui/plans/", import.meta.url), index = JSON.parse(Deno.readTextFileSync(new URL("index.json", dir))), info = index["3"], shapes = JSON.parse(Deno.readTextFileSync(new URL("3-zones.json", dir))), g = groundOf(shapes, info), u = g.unit;
const B = EYE.back * Math.cos(0.2);
let seed = 3;
const r = () => (seed = (seed * 48271) % 2147483647) / 2147483647 - 0.5;

/** Steps of the eye of somebody who goes through these places of the plan, ten a second, each measured with some mistake. */
function walk(points: [number, number][], t0: number, speed = 7, wrong = 0.12): { steps: Step[]; way: { t: number; x: number; y: number; look: number }[] } {
  const steps: Step[] = [], way: { t: number; x: number; y: number; look: number }[] = [], dt = 0.1;
  let [x, y] = points[0].map((v) => v / u), look = Math.atan2(points[1][1] / u - y, points[1][0] / u - x), t = t0;
  way.push({ t, x: x * u, y: y * u, look });
  for (const [px, py] of points.slice(1)) {
    for (let far = Math.hypot(px / u - x, py / u - y); far > 0.4; far = Math.hypot(px / u - x, py / u - y)) {
      const to = Math.atan2(py / u - y, px / u - x), turn = Math.max(-0.35, Math.min(0.35, Math.atan2(Math.sin(to - look), Math.cos(to - look)))), go = Math.min(far, speed * dt), nx = x + Math.cos(to) * go, ny = y + Math.sin(to) * go;
      const ex = nx - Math.cos(look + turn) * B - (x - Math.cos(look) * B), ey = ny - Math.sin(look + turn) * B - (y - Math.sin(look) * B), right = ey * Math.cos(look) - ex * Math.sin(look), ahead = ex * Math.cos(look) + ey * Math.sin(look);
      t += dt, x = nx, y = ny, look += turn;
      steps.push({ t, dt, turn: turn * (0.96 + wrong * r()) + 0.02 * r(), right: right + 0.12 * r(), ahead: ahead * (0.95 + wrong * r()) + 0.12 * r(), from: 0.2, tilt: 0.2, sure: 0.9, ways: null });
      way.push({ t, x: x * u, y: y * u, look });
    }
  }
  return { steps, way };
}
const base = info.rules.zones.base[0] as [number, number], centre: [number, number] = [421, 297.5], ROUTE: [number, number][] = [[118, 309], [170, 300], [215, 330], [262, 330], [300, 262], [352, 250], [380, 300], [420, 330], [470, 300]];

Deno.test("the strokes of a plan are read as they are drawn", () => {
  assertEquals(strokes("M10 20h5v-5l-2.5.5z").map((l) => l.map((p) => p.map((v) => Math.round(v * 10) / 10))), [[[10, 20], [15, 20], [15, 15], [12.5, 15.5], [10, 20]]]);
  assertEquals(strokes("M1 1l2 0m3 1l1 1").map((l) => l.length), [2, 2]);
});

Deno.test("the way of a life is found from its steps, a few units off at most", () => {
  const { steps, way } = walk(ROUTE, 0), trail = trailOf({ ground: g, base, centre, lives: [[0, 60]], steps });
  assertEquals(trail.length, 1);
  const kept = packed(trail), off = way.filter((p) => p.t > 1).map((p) => { const q = onTrail(kept, p.t)!; return Math.hypot(q.x - p.x, q.y - p.y); }).sort((a, b) => a - b);
  // The whole map is about 800 of these units long.
  assert(off[off.length >> 1] < 26 && off.at(-1)! < 60, `median ${off[off.length >> 1].toFixed(0)}, most ${off.at(-1)!.toFixed(0)}`);
});

Deno.test("a place read on the opened map sets the way right, before and after", () => {
  const { steps, way } = walk(ROUTE, 0, 7, 0.3), mid = way[Math.floor(way.length * 0.6)], known = { t: mid.t, x: mid.x / u, y: mid.y / u, look: mid.look, wide: 0.8, fan: 0.2 }, cut = steps.filter((s) => s.t < mid.t - 0.3 || s.t > mid.t + 0.3);
  const far = (trail: ReturnType<typeof trailOf>) => { const kept = packed(trail), l = way.filter((p) => p.t > mid.t - 3 && p.t < mid.t + 3).flatMap((p) => { const q = onTrail(kept, p.t); return q ? [Math.hypot(q.x - p.x, q.y - p.y)] : []; }); return l.reduce((a, b) => a + b, 0) / l.length; };
  const with_ = far(trailOf({ ground: g, base, centre, lives: [[0, 60]], steps: cut, known: [known] }));
  assert(with_ < 12, `${with_.toFixed(0)} units off next to a known place`);
});

Deno.test("a jump chosen on the open map breaks the thread: nobody is shown where they are not known to be", () => {
  const a = walk(ROUTE.slice(0, 5), 0), t1 = a.steps.at(-1)!.t, sky: Step[] = Array.from({ length: 20 }, (_, i) => ({ t: t1 + 1 + (i + 1) / 10, dt: 0.1, turn: 0, right: 0, ahead: 0.4, from: 0.2, tilt: 0.2, sure: i > 5 && i < 14 ? 0.1 : 0.8, ways: null })), b = walk([[600, 280], [560, 300], [520, 300]], t1 + 3);
  const trail = packed(trailOf({ ground: g, base, centre, lives: [[0, 60]], steps: [...a.steps, ...sky, ...b.steps] }));
  assertEquals([onTrail(trail, t1 + 2), onTrail(trail, t1 + 4)], [null, null]);
  assert(onTrail(trail, t1 - 1));
  // The map was only looked at: the way goes on.
  const look = walk([[300, 262], [352, 250], [380, 300]], t1 + 0.8), on = packed(trailOf({ ground: g, base, centre, lives: [[0, 60]], steps: [...a.steps, ...look.steps] }));
  assert(onTrail(on, t1 + 3));
});

Deno.test("each return begins at the base again, and the look goes with the lines of the plan", () => {
  const a = walk(ROUTE.slice(0, 4), 0), b = walk(ROUTE.slice(0, 4), 30), trail = packed(trailOf({ ground: g, base, centre, lives: [[0, 20], [30, 60]], steps: [...a.steps, ...b.steps] })), at = onTrail(trail, 30.6)!;
  assert(Math.hypot(at.x - base[0], at.y - base[1]) < 45, JSON.stringify(at));
  assertEquals(onTrail(trail, 25), null);
  // Lines that run across and straight ahead, seen by somebody who looks 20 degrees off the plan.
  const ways = new Float32Array(180), north = (ways[70] = 200, ways[160] = 200, compass(g, ways))!;
  assertEquals(north.indexOf(Math.max(...north)) % 90, 20);
  assertEquals(compass(g, new Float32Array(180)), null);
});

Deno.test("the way between two places meets both", () => {
  const { steps, way } = walk(ROUTE.slice(3), 0, 7, 0.4), first = way[0], end = way.at(-1)!, legs = legsOf(steps), k = (p: typeof first) => ({ t: p.t, x: p.x / u, y: p.y / u, look: p.look, wide: 1, fan: 0.2 }), places = wayBetween(g, legs, k(first), k(end));
  assert(Math.hypot(places[0].x * u - first.x, places[0].y * u - first.y) < 12 && Math.hypot(places.at(-1)!.x * u - end.x, places.at(-1)!.y * u - end.y) < 12);
});
