import { assert_ as assert, assertAlmostEquals } from "./_assert.ts";
import { greys, level, plumb, type Step, Steps } from "../app/ui/js/vision/steps.js";
import { compass, groundOf, legsOf } from "../app/ui/js/vision/trail.js";
import { CRATES, picture, type Pose } from "./place_draw.ts";

const DEG = Math.PI / 180, around = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

Deno.test("the upright lines of the scenery tell how far down the eye looks", () => {
  for (const deg of [2, 12, 24]) {
    const got = plumb(greys(picture({ x: 0, y: 0, look: 0.3, tilt: deg * DEG }, 2))[0]);
    assert(got && got.clear > 2.4, `${deg}: ${got?.clear}`);
    assertAlmostEquals(got.tilt / DEG, deg, 2.2);
  }
});

Deno.test("the level lines tell which way the eye looks, a quarter turn aside", () => {
  // The same place as a plan: a line of the practice range is 5 units, and so is `line` here.
  const box = (x: number, y: number, w: number, d: number) => `M${x - w / 2} ${y - d / 2}h${w}v${d}h${-w}z`, g = groundOf({ f: "M-40-40h100v80h-100z", m: CRATES.map(([x, y, w, d]) => box(x, y, w, d)).join("") }, { line: 5, box: [-40, -40, 100, 80] });
  for (const deg of [10, 35, 70]) {
    const north = compass(g, level(greys(picture({ x: 0, y: 0, look: deg * DEG, tilt: 14 * DEG }, 3, true))[0], 14 * DEG))!, best = north.indexOf(Math.max(...north)) % 90;
    assert(Math.min(Math.abs(best - deg), 90 - Math.abs(best - deg)) <= 3, `${deg}: ${best}`);
  }
});

Deno.test("a walk is followed from the pictures alone: a few steps, two turns, back again", () => {
  const at: Pose = { x: 0, y: 0, look: 0, tilt: 12 * DEG }, s = new Steps(), steps: Step[] = [], FPS = 15, way: Pose[] = [];
  // Ahead at a run, a turn to the right while walking, sideways, a quick turn to the left, ahead as a swimmer.
  for (const [sec, ahead, right, turn, nod] of [[0.6, 5.8, 0, 0, 0], [0.6, 4, 0, 70, 6], [0.4, 0, 5, 0, 0], [0.4, 2, 0, -150, -8], [0.6, 9, 0, 10, 0]]) {
    for (let i = 0; i < sec * FPS; i++) {
      at.x += (Math.cos(at.look) * ahead - Math.sin(at.look) * right) / FPS, at.y += (Math.sin(at.look) * ahead + Math.cos(at.look) * right) / FPS, at.look += (turn * DEG) / FPS, at.tilt += (nod * DEG) / FPS;
      way.push({ ...at });
    }
  }
  s.next(0, picture({ x: 0, y: 0, look: 0, tilt: 12 * DEG }));
  way.forEach((p, i) => { const x = s.next((i + 1) / FPS, picture(p)); assert(x); steps.push(x); });
  const end = way.at(-1)!, legs = legsOf(steps);
  let x = 0, y = 0, look = 0;
  for (const l of legs) x += Math.cos(look) * l.ahead - Math.sin(look) * l.right, y += Math.sin(look) * l.ahead + Math.cos(look) * l.right, look += l.turn;
  const long = 3.5 + 2.4 + 2 + 0.8 + 5.4, off = Math.hypot(x - end.x, y - end.y);
  assert(off < 0.1 * long, `off by ${off.toFixed(1)} after ${long} units: ${x.toFixed(1)},${y.toFixed(1)} for ${end.x.toFixed(1)},${end.y.toFixed(1)}`);
  assert(Math.abs(around(look - end.look)) < 6 * DEG, `look ${(look / DEG).toFixed(0)} for ${(end.look / DEG).toFixed(0)}`);
});
