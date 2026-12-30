// The way of a player on the plan (1.9.6): from steps with their mistakes back to where they were, on a real plan.
import { assert_ as assert, assertEquals } from "./_assert.ts";
import { compass, groundOf, legsOf, onTrail, outlook, packed, strokes, trailOf, wayBetween } from "../app/ui/js/vision/trail.js";
import { EYE, type Step } from "../app/ui/js/vision/steps.js";

const dir = new URL("../app/ui/plans/", import.meta.url), index = JSON.parse(Deno.readTextFileSync(new URL("index.json", dir))), info = index["3"], shapes = JSON.parse(Deno.readTextFileSync(new URL("3-zones.json", dir))), g = groundOf(shapes, info), u = g.unit;
const B = EYE.back * Math.cos(0.2);
let seed = 3;
const r = () => (seed = (seed * 48271) % 2147483647) / 2147483647 - 0.5;

/** The lines of a stage that run along the plan and across it, as somebody sees them who looks that way. */
const lined = (look: number) => { const l = new Float32Array(180), a = Math.round((look * 180) / Math.PI); for (const w of [90 - a, 180 - a]) l[((w % 180) + 180) % 180] = 200; return l; };
/** Steps of the eye of somebody who goes through these places of the plan, ten a second, each measured with some mistake; `lines`: the lines of the stage are seen as well. */
function walk(points: [number, number][], t0: number, speed = 7, wrong = 0.12, lines = false): { steps: Step[]; way: { t: number; x: number; y: number; look: number }[] } {
  const steps: Step[] = [], way: { t: number; x: number; y: number; look: number }[] = [], dt = 0.1;
  let [x, y] = points[0].map((v) => v / u), look = Math.atan2(points[1][1] / u - y, points[1][0] / u - x), t = t0;
  way.push({ t, x: x * u, y: y * u, look });
  for (const [px, py] of points.slice(1)) {
    for (let far = Math.hypot(px / u - x, py / u - y); far > 0.4; far = Math.hypot(px / u - x, py / u - y)) {
      const to = Math.atan2(py / u - y, px / u - x), turn = Math.max(-0.35, Math.min(0.35, Math.atan2(Math.sin(to - look), Math.cos(to - look)))), go = Math.min(far, speed * dt), nx = x + Math.cos(to) * go, ny = y + Math.sin(to) * go;
      const ex = nx - Math.cos(look + turn) * B - (x - Math.cos(look) * B), ey = ny - Math.sin(look + turn) * B - (y - Math.sin(look) * B), right = ey * Math.cos(look) - ex * Math.sin(look), ahead = ex * Math.cos(look) + ey * Math.sin(look);
      t += dt, x = nx, y = ny, look += turn;
      steps.push({ t, dt, turn: turn * (0.96 + wrong * r()) + 0.02 * r(), right: right + 0.12 * r(), ahead: ahead * (0.95 + wrong * r()) + 0.12 * r(), from: 0.2, tilt: 0.2, sure: 0.9, ways: lines && steps.length % 3 === 0 ? lined(look) : null });
      way.push({ t, x: x * u, y: y * u, look });
    }
  }
  return { steps, way };
}
const base = info.rules.zones.base[0] as [number, number], centre: [number, number] = [421, 297.5];
/** A life, from where the flight out of the base ends, about three lines of the range in front of it. */
const ROUTE: [number, number][] = [[156, 303], [170, 300], [215, 330], [262, 330], [300, 262], [352, 250], [380, 300], [420, 330], [470, 300]];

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
  const { steps, way } = walk(ROUTE, 0, 7, 0.3), straight = (i: number) => Math.abs(way[i + 5].look - way[i - 5].look) < 0.05, mid = way.find((_, i) => i > way.length / 2 && straight(i))!, known = { t: mid.t, x: mid.x / u, y: mid.y / u, look: mid.look, wide: 0.8, fan: 0.2 }, cut = steps.filter((s) => s.t < mid.t - 0.3 || s.t > mid.t + 0.3);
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
  assert(Math.hypot(at.x - ROUTE[0][0], at.y - ROUTE[0][1]) < 25, JSON.stringify(at));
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

/** A super jump: the eye sees nothing it can follow for most of it. */
const flight = (t0: number, sec: number): Step[] => Array.from({ length: Math.round(sec * 10) }, (_, i) => ({ t: t0 + (i + 1) / 10, dt: 0.1, turn: 0, right: 0, ahead: 0.3, from: 0.2, tilt: 0.9, sure: i % 7 === 3 ? 0.5 : 0.1, ways: null }));
const gap = (trail: number[][], way: { t: number; x: number; y: number }[], from: number, to: number) => {
  const l = way.filter((p) => p.t > from && p.t < to).flatMap((p) => { const q = onTrail(trail, p.t); return q ? [Math.hypot(q.x - p.x, q.y - p.y)] : []; });
  return l.length ? l.reduce((a, b) => a + b, 0) / l.length : NaN;
};

Deno.test("a super jump taken as soon as they are back does not begin at the base (1.9.8)", () => {
  // Back at 30, in the air for two seconds and a half, then on the way next to a mate, far from the base.
  const b = walk([[470, 300], [520, 300], [560, 300], [600, 280]], 32.6), steps = [...flight(30, 2.6), ...b.steps], lives: [number, number][] = [[30, 60]];
  assertEquals(packed(trailOf({ ground: g, base, centre, lives, steps })), [], "nobody knows where they landed");
  // The map they jumped from showed three mates: one of them it was.
  const seats = [{ t: 29.6, places: [[200, 330], [474, 302], [330, 250]].map(([x, y]) => ({ x: x / u, y: y / u })) }], end = b.way.at(-1)!, known = [{ t: end.t, x: end.x / u, y: end.y / u, look: null, wide: 1, fan: 3 }];
  const trail = packed(trailOf({ ground: g, base, centre, lives: [[30, end.t]], steps, seats, known }));
  assert(gap(trail, b.way, 33, 99) < 20, `${gap(trail, b.way, 33, 99).toFixed(0)} units off`);
  // Old news: whoever was there a long time before the jump may be anywhere.
  assertEquals(packed(trailOf({ ground: g, base, centre, lives, steps, seats: [{ ...seats[0], t: 12 }] })), []);
  // The one they chose is worth more than the last look at all of them.
  const chose = packed(trailOf({ ground: g, base, centre, lives: [[30, end.t]], steps, seats: [{ t: 29.2, places: [seats[0].places[1]], sure: true }, ...seats] }));
  assert(gap(chose, b.way, 32.6, 33.6) < 20, `${gap(chose, b.way, 32.6, 33.6).toFixed(0)} units off`);
  // The flight from the base that begins every life is short: they are still followed.
  const c = walk(ROUTE.slice(0, 5), 31);
  const off = gap(packed(trailOf({ ground: g, base, centre, lives, steps: [...flight(30.4, 0.5), ...c.steps] })), c.way, 32, 99);
  assert(off < 60, `${off.toFixed(0)} units off`);
});

Deno.test("a jump where one picture in four can be followed is known by the lines of the stage, seen from above as if the eye looked up (1.9.8)", () => {
  const b = walk([[470, 300], [520, 300], [560, 300], [600, 280]], 32.4), air = (aloft: boolean) => Array.from({ length: 24 }, (_, i) => ({ t: 30 + (i + 1) / 10, dt: 0.1, turn: 0, right: 0, ahead: 0.3, from: 0.2, tilt: 0.2, aloft, sure: i % 4 > 1 ? 0.6 : 0.1, ways: null }));
  const of = (aloft: boolean) => packed(trailOf({ ground: g, base, centre, lives: [[30, 60]], steps: [...air(aloft), ...b.steps] }));
  assertEquals(of(true), [], "nobody knows where they landed");
  assert(of(false).length === 1, "lost now and then, but on the ground");
});
Deno.test("where a slow PC follows four pictures a second, three of them lost in a row are no jump; a whole flight still is one (1.9.8)", () => {
  const b = walk(ROUTE.slice(0, 5), 31), few = (n: number) => Array.from({ length: n }, (_, i) => ({ t: 30 + (i + 1) * 0.27, dt: 0.27, turn: 0, right: 0, ahead: 0, from: 0.2, tilt: 0.2, sure: 0, ways: null }));
  const of = (n: number) => packed(trailOf({ ground: g, base, centre, lives: [[30, 60]], steps: [...few(n), ...b.steps.map((s) => ({ ...s, t: s.t + n * 0.27 - 1 }))] }));
  assertEquals([of(3).length, of(10).length], [1, 0]);
});
Deno.test("nobody jumps without the map: when it was not open just before, a second lost on the way back is no jump (1.9.8)", () => {
  const c = walk(ROUTE.slice(0, 5), 31.4), steps = [...flight(30.3, 1.1), ...c.steps], of = (opens?: number[]) => packed(trailOf({ ground: g, base, centre, lives: [[30, 60]], steps, opens }));
  assertEquals([of(), of([12, 28.5])], [[], []], "it was open while they waited: it may have been one");
  const off = gap(of([12]), c.way, 32.5, 99);
  assert(off < 60, `${off.toFixed(0)} units off`);
});

Deno.test("what was lost may have been a turn: from there on nobody is sure of where they look (1.9.8)", () => {
  // The turn at the third corner is not seen at all: three steps in a row are lost.
  const { steps, way } = walk([[156, 303], [170, 300], [262, 300], [262, 370], [262, 430]], 0), big = steps.reduce((n, x, i) => (Math.abs(x.turn) > Math.abs(steps[n].turn) ? i : n), 0), lost = steps.map((x, i) => (Math.abs(i - big) < 3 ? { ...x, turn: 0, right: 0, ahead: 0, sure: 0 } : x));
  const wide = (l: typeof steps) => onTrail(packed(trailOf({ ground: g, base, centre, lives: [[0, 60]], steps: l })), way.at(-1)!.t - 0.3)!, seen = wide(steps), blind = wide(lost), end = way.at(-1)!, off = Math.hypot(blind.x - end.x, blind.y - end.y);
  assert(blind.wide > seen.wide * 1.25 && off < 2.5 * blind.wide, `${blind.wide.toFixed(0)} for ${seen.wide.toFixed(0)}, ${off.toFixed(0)} off`);
});

Deno.test("where they fell says the way was another one: what led elsewhere is not told", () => {
  // The steps look like those of a walk from the base; the cross is at the other end of the stage.
  const a = walk([[156, 303], [170, 300], [215, 330], [262, 330]], 0), end = { t: a.way.at(-1)!.t, x: 640 / u, y: 290 / u, look: null, wide: 1, fan: 3 }, trail = packed(trailOf({ ground: g, base, centre, lives: [[0, end.t]], steps: a.steps, known: [end] })), last = onTrail(trail, end.t - 0.05)!, first = onTrail(trail, 1);
  assert(Math.hypot(last.x - 640, last.y - 290) < 15);
  assert(!first || first.x > 400, JSON.stringify(first));
});

Deno.test("the longer nothing says where they are, the wider it may be", () => {
  const { steps } = walk([...ROUTE, ...[...ROUTE].reverse(), ...ROUTE], 0), trail = packed(trailOf({ ground: g, base, centre, lives: [[0, 400]], steps })), at = [2, 14, 38].map((t) => onTrail(trail, t)?.wide ?? NaN);
  assert(at[0] < 40 && at[1] > at[0] * 1.2 && at[2] > at[0] * 1.2, at.map((v) => v.toFixed(0)).join(" < "));
});
Deno.test("a match that goes on: asked again each second, the way is the same as asked at once, and only its new steps are worked out (1.9.8)", () => {
  const { steps, way } = walk([...ROUTE, ...[...ROUTE].reverse(), ...ROUTE], 0), end = way.at(-1)!, cross = { t: end.t + 0.1, x: end.x / u, y: end.y / u, look: null, wide: 1, fan: 3 };
  /** What is known after so many steps; on a plan of its own, nothing is known from before. */
  const ask = (n: number, ground: typeof g, o = {}) => packed(trailOf({ ground, base, centre, lives: [[0, steps[n - 1].t]], steps: steps.slice(0, n), ...o })), all = steps.length, cuts = Array.from({ length: 40 }, (_, i) => Math.round(all * (i + 1) / 40));
  const a = performance.now(), want = cuts.map((n) => ask(n, { ...g })), b = performance.now(), mine = { ...g }, got = cuts.map((n) => ask(n, mine)), c = performance.now();
  assertEquals(got, want);
  assert(c - b < (b - a) / 2, `${Math.round(c - b)} ms, and ${Math.round(b - a)} for each of them from the start`);
  // The last steps were none (the map was opening), then the match goes on; and where they fell weighs on the whole way, without changing what comes after.
  assertEquals(ask(all - 30, mine), ask(all - 30, { ...g }));
  assertEquals(ask(all, mine, { known: [cross] }), ask(all, { ...g }, { known: [cross] }));
  assertEquals(ask(all, mine), want.at(-1));
});
Deno.test("a life whose beginning nobody followed does not start at the base: they left it long ago (1.9.8)", () => {
  const { steps, way } = walk(ROUTE, 0), late = steps.filter((s) => s.t > 6), seen = way.find((p) => p.t > 8)!, trail = packed(trailOf({ ground: g, base, centre, lives: [[0, 60]], steps: late }));
  assertEquals(trail, [], "nobody knows where they are");
  // The opened map says it, then they are followed from there, and back to the first step.
  const known = { t: seen.t, x: seen.x / u, y: seen.y / u, look: seen.look, wide: 1, fan: 0.3 }, l = packed(trailOf({ ground: g, base, centre, lives: [[0, 60]], steps: late.filter((s) => Math.abs(s.t - seen.t) > 0.3), known: [known] })), q = onTrail(l, seen.t + 2)!, p = way.find((x) => x.t > seen.t + 2)!;
  assert(Math.hypot(q.x - p.x, q.y - p.y) < 25, JSON.stringify([q, p]));
});
const planOf = (no: string, file: string) => ({ info: index[no], ground: groundOf(JSON.parse(Deno.readTextFileSync(new URL(`${no}-${file}.json`, dir))), index[no]) });
Deno.test("whoever comes back first looks where the floor goes on in front of the base, wherever the middle is (1.9.8)", () => {
  // Both teams of this stage start at the bottom of the plan: the middle is to the right, and the way out goes up.
  const { info, ground } = planOf("24", "clams"), [a, b] = info.rules.clams.base, mid: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], k = ground.unit / u;
  const { steps, way } = walk([[a[0], a[1] - 80], [240, 340], [228, 262], [228, 200], [282, 170]].map(([x, y]) => [x / k, y / k]), 0, 7, 0.12, true), trail = packed(trailOf({ ground, base: a, centre: mid, lives: [[0, 60]], steps }));
  const off = way.filter((p) => p.t > 1).map((p) => { const q = onTrail(trail, p.t)!; return Math.hypot(q.x - p.x * k, q.y - p.y * k) / info.line; }).sort((x, y) => x - y);
  assert(off[off.length >> 1] < 1.2 && off.at(-1)! < 2.2, `median ${off[off.length >> 1].toFixed(1)} lines, most ${off.at(-1)!.toFixed(1)}`);
});
Deno.test("on every stage, in every mode, there is floor where they are thought to look (1.9.8)", () => {
  const bad: string[] = [];
  for (const [no, i] of Object.entries(index as Record<string, { rules: Record<string, { states: string[]; base: [number, number][] }> }>)) for (const [rule, r] of Object.entries(i.rules)) {
    const { ground } = planOf(no, `${rule}${r.states[0] ? `-${r.states[0]}` : ""}`), [a, b] = r.base, w = ground.unit;
    for (const [x, y] of [[a, b], [b, a]].map(([p, q]) => [p, Math.atan2(q[1] - p[1], q[0] - p[0])] as [number[], number])) {
      const looks = outlook(ground, x[0] / w, x[1] / w, y), best = looks.indexOf(Math.max(...looks)), way = ((best + 0.5) * 2 * Math.PI) / looks.length, far = [5, 10, 15, 20].filter((d) => ground.off[Math.floor(x[1] / w + d * Math.sin(way) - ground.y0) * ground.w + Math.floor(x[0] / w + d * Math.cos(way) - ground.x0)] <= 1.5).length;
      if (far < 4 || Math.abs([...looks].reduce((n, v) => n + v, 0) - 1) > 1e-6) bad.push(`${no} ${rule}: ${far}`);
    }
  }
  assertEquals(bad, []);
});
Deno.test("how far off a way may be is what it is off, when steps come out too short or too long for seconds on end and some are lost (1.9.8)", () => {
  // From a crate the ground is further down than the feet: every step is longer than it looks, until they are down again.
  const all: { off: number; wide: number }[] = [];
  for (let n = 0; n < 14; n++) {
    seed = 1000 + 77 * n;
    const { steps, way } = walk([...ROUTE, ...[...ROUTE].reverse().slice(1, 6)], 0);
    let long = 0, blind = 0;
    const seen = steps.map((x) => {
      long = long * 0.96 + 0.075 * (r() + r() + r()), blind = blind > 0 ? blind - 1 : r() > 0.485 ? 2 : 0;
      const m = Math.exp(-long - 0.1);
      return blind ? { ...x, turn: x.turn + (r() > 0.3 ? 0.5 * r() : 0.04 * r()), right: 0, ahead: 0, sure: 0 } : { ...x, right: x.right * m, ahead: x.ahead * m };
    });
    const trail = packed(trailOf({ ground: g, base, centre, lives: [[0, 90]], steps: seen }));
    for (const t of [4, 8, 12, 16]) {
      const p = way.find((q) => q.t >= t), q = p && onTrail(trail, t);
      if (q) all.push({ off: Math.hypot(q.x - p.x, q.y - p.y) / info.line, wide: q.wide / info.line });
    }
  }
  const held = all.filter((x) => x.off < 1.6 * x.wide).length / all.length, wide = all.map((x) => x.wide).sort((x, y) => x - y)[all.length >> 1];
  assert(all.length > 40 && held > 0.85 && wide < 3.2, `${all.length} places, ${(100 * held).toFixed(0)} % as said, ${wide.toFixed(1)} lines wide`);
});
Deno.test("when the first moments of a life were not looked at, they are as lost as any others: the way starts wider (1.9.8)", () => {
  const { steps } = walk(ROUTE, 0), at = (from: number) => onTrail(packed(trailOf({ ground: g, base, centre, lives: [[0, 60]], steps: steps.filter((s) => s.t > from) })), 3.5)!, all = at(0), late = at(1.8);
  assert(late.wide > all.wide * 1.25, `${late.wide.toFixed(0)} for ${all.wide.toFixed(0)}`);
});
Deno.test("a step that is as good as lost says nothing: a turn it gives was none, most of the time (1.9.8)", () => {
  // A flash in the middle of a straight way: one step of it comes out as a turn of 60 degrees, and nobody believes it.
  const { steps, way } = walk(ROUTE.slice(0, 5), 0), at = 14, off = (l: typeof steps) => { const q = onTrail(packed(trailOf({ ground: g, base, centre, lives: [[0, 60]], steps: l })), way.at(-1)!.t - 0.2)!, p = way.at(-3)!; return Math.hypot(q.x - p.x, q.y - p.y) / info.line; };
  const flash = steps.map((x, i) => (i === at ? { ...x, turn: x.turn + 60 * Math.PI / 180, right: 1.2, ahead: -0.8, sure: 0.005 } : x));
  assert(off(flash) < off(steps) + 0.6, `${off(flash).toFixed(1)} lines off, ${off(steps).toFixed(1)} without it`);
  // One that holds a little is right more often than not: what it says counts.
  const turns = (sure: number) => legsOf(steps.map((x, i) => (i === at ? { ...x, turn: 0.5, sure } : { ...x, turn: 0 }))).reduce((n, l) => n + l.turn, 0);
  assertEquals([0.01, 0.15].map((v) => Math.round(turns(v) * 100) / 100), [0, 0.5]);
});
