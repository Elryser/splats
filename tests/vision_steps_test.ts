import { assert_ as assert, assertAlmostEquals, assertEquals } from "./_assert.ts";
import { greys, level, plumb, SIZE, type Step, Steps } from "../app/ui/js/vision/steps.js";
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

Deno.test("the edge of a wall that looks upright for a moment does not say where the eye looks, as long as the ground is followed for sure, however many pictures a second there are (1.9.8)", () => {
  /** Slanted edges on the left of the picture: all of them point at the place that would be right above an eye that looks up by 22 degrees. */
  const wall = (px: Uint8ClampedArray) => {
    const W = SIZE.w, H = SIZE.h, top = H / 2 - (H / 2 / Math.tan((55 * Math.PI) / 360)) / Math.tan(22 * DEG);
    for (let y = 44; y < 215; y++) for (let k = 0; k < 9; k++) {
      const x0 = 12 + k * 17, x = x0 + ((W / 2 - x0) * (215 - y)) / (215 - top), v = k % 2 ? 235 : 12;
      for (let x1 = Math.round(x); x1 < x + ((W / 2 - x0) * 0) + 17; x1++) if (x1 < 175) px.fill(v, (y * W + x1) * 4, (y * W + x1) * 4 + 3);
    }
    return px;
  };
  for (const fps of [15, 30]) {
    const s = new Steps(), sure: number[] = [], tilt: number[] = [];
    for (let i = 0; i < fps * 1.2; i++) {
      const t = i / fps, px = picture({ x: t * 4, y: 0, look: 0, tilt: 14 * DEG }), x = s.next(t, t > 0.3 && t < 0.95 ? wall(px) : px);
      if (x) sure.push(x.sure), tilt.push(x.tilt / DEG);
    }
    assert(Math.min(...tilt) > 6 && Math.max(...tilt) < 24, `${fps} a second: from ${Math.min(...tilt).toFixed(0)} to ${Math.max(...tilt).toFixed(0)} degrees`);
    assert(sure.filter((v) => v < 0.35).length < 4, `${fps} a second: ${sure.map((v) => v.toFixed(1)).join(" ")}`);
  }
});
Deno.test("in the air above the base, where nothing can be followed, the lines of the stage look like those of somebody who looks up: the eye is not thought to (1.9.8)", () => {
  // The floor of the base runs away from them on both sides, over a picture that changes too fast.
  const W = SIZE.w, H = SIZE.h, top = H / 2 - (H / 2 / Math.tan((55 * Math.PI) / 360)) / Math.tan(33 * DEG);
  let n = 5;
  const r = () => (n = (n * 48271) % 2147483647) / 2147483647, above = () => {
    const px = new Uint8ClampedArray(W * H * 4).fill(255);
    for (let i = 0; i < 500; i++) for (let x = r() * W | 0, y = r() * H | 0, v = 90 + r() * 60, a = 0; a < 90; a++) px.fill(v, ((Math.min(H - 1, y + (a / 10 | 0))) * W + Math.min(W - 1, x + a % 10)) * 4, ((Math.min(H - 1, y + (a / 10 | 0))) * W + Math.min(W - 1, x + a % 10)) * 4 + 3);
    for (let k = -14; k < 15; k++) for (let y = 30, x0 = W / 2 + k * 34 + r() * 6; y < H - 10; y++) for (let x = Math.round(x0 + ((W / 2 - x0) * (H - y)) / (H - top)), i = 0; i < 9; i++) if (x + i > 0 && x + i < W) px.fill(k % 2 ? 235 : 12, (y * W + x + i) * 4, (y * W + x + i) * 4 + 3);
    return px;
  };
  for (const fps of [6, 15]) {
    const s = new Steps(), tilt: number[] = [], high: boolean[] = [], back: number[] = [];
    s.next(0, picture({ x: 0, y: 0, look: 0, tilt: 14 * DEG }));
    for (let i = 1; i <= fps * 1.3; i++) {
      const x = s.next(i / fps, above())!;
      tilt.push(x.tilt / DEG), high.push(!!x.aloft);
    }
    for (let i = 0, t0 = 1.3 + 1 / fps; i < 6; i++) back.push(s.next(t0 + i / 15, picture({ x: 2 + i * 0.3, y: 0, look: 0, tilt: 14 * DEG }))!.sure);
    assert(Math.min(...tilt) > -9, `${fps} a second: ${tilt.map((v) => v.toFixed(0)).join(" ")}`);
    // What the lines say is told all the same, once it has lasted: it is how a jump over the map is known.
    assertEquals([high[0], high.at(-1)], [false, true], `${fps} a second: ${high.map(Number).join("")}`);
    assert(back.slice(2).every((v) => v > 0.5), `${fps} a second, back on the ground: ${back.map((v) => v.toFixed(1)).join(" ")}`);
  }
});
