import { assert_ as assert, assertAlmostEquals } from "./_assert.ts";
import { EYE, eyeAt, greys, level, plumb, SIZE, type Step, Steps } from "../app/ui/js/vision/steps.js";
import { compass, groundOf, legsOf } from "../app/ui/js/vision/trail.js";

// A small invented place: a floor with blots of two inks, crates of several sizes, walls far away. Seen by an eye 5 behind and 1.9 above whoever walks there.
const W = SIZE.w, H = SIZE.h, LENS = (H / 2) / Math.tan((55 * Math.PI) / 360);
const noise = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const soft = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (noise(i, j) * (1 - a) + noise(i + 1, j) * a) * (1 - b) + (noise(i, j + 1) * (1 - a) + noise(i + 1, j + 1) * a) * b; };
const CRATES = [[8, 3, 2, 2, 1.6], [14, -4, 3, 2, 2.4], [22, 6, 2, 4, 3], [5, -7, 2, 2, 2], [30, -10, 6, 3, 4], [30, 12, 4, 4, 5], [-8, 6, 3, 3, 3], [-10, -9, 4, 2, 4], [16, 14, 5, 2, 3], [44, 0, 2, 30, 7], [-22, 0, 2, 40, 7], [10, 26, 60, 2, 7], [10, -26, 60, 2, 7]];
type Pose = { x: number; y: number; look: number; tilt: number };
/** One picture: x to the right and y down on the ground, a look of 0 to the right, clockwise. `fine`: made of so many smaller ones each way, for lines as clean as those of a video; `seams`: a floor of slabs. */
function picture(pose: Pose, fine = 1, seams = false) {
  if (fine === 1) return one(pose, 0, 0, seams);
  const sum = new Float32Array(W * H * 4), n = fine * fine;
  for (let k = 0; k < n; k++) one(pose, ((k % fine) + 0.5) / fine - 0.5, (Math.floor(k / fine) + 0.5) / fine - 0.5, seams).forEach((v, i) => sum[i] += v / n);
  return Uint8ClampedArray.from(sum);
}
function one({ x, y, look, tilt }: Pose, su: number, sv: number, seams: boolean) {
  const out = new Uint8ClampedArray(W * H * 4), c = Math.cos(tilt), s = Math.sin(tilt), fx = Math.cos(look), fy = Math.sin(look), up = eyeAt(tilt), ex = x - fx * EYE.back * c, ey = y - fy * EYE.back * c;
  for (let v = 0, i = 0; v < H; v++) for (let u = 0; u < W; u++, i += 4) {
    const a = (u + su - W / 2) / LENS, b = (v + sv - H / 2) / LENS, ahead = c - b * s, down = b * c + s, dx = fx * ahead - fy * a, dy = fy * ahead + fx * a;
    let best = down > 1e-4 ? up / down : 1e9, r = 150, g = 190, l = 225;
    if (best < 1e9) { const px = ex + dx * best, py = ey + dy * best, n = soft(px * 0.55, py * 0.55) + 0.4 * soft(px * 1.7, py * 1.7), k = 0.9 + 0.2 * soft(px * 4, py * 4); [r, g, l] = n > 0.75 ? [226 * k, 60 * k, 120 * k] : n > 0.6 ? [120 * k, 118 * k, 112 * k] : [30 * k, 165 * k, 150 * k]; if (seams && best < 40 && Math.min(Math.abs(px / 5 - Math.round(px / 5)), Math.abs(py / 5 - Math.round(py / 5))) < 0.03) [r, g, l] = [40, 40, 44]; }
    for (const [cx, cy, w, d, h] of CRATES) {
      let t0 = 0.05, t1 = best, side = 0;
      for (const [o, q, lo, hi, m] of [[ex, dx, cx - w / 2, cx + w / 2, 1], [ey, dy, cy - d / 2, cy + d / 2, 2], [up, -down, 0, h, 3]]) {
        const p = 1 / (Math.abs(q) < 1e-9 ? 1e-9 : q), n = Math.min((lo - o) * p, (hi - o) * p), f = Math.max((lo - o) * p, (hi - o) * p);
        if (n > t0) t0 = n, side = m;
        t1 = Math.min(t1, f);
      }
      if (side && t0 < t1 && t0 < best) { best = t0; const px = ex + dx * t0, py = ey + dy * t0, pz = up - down * t0, k = (side === 1 ? 0.7 : side === 2 ? 0.95 : 1.15) * (0.8 + 0.4 * soft((px + py) * 2 + cx, pz * 2 + cy)); [r, g, l] = [(90 + 60 * noise(cx, 1)) * k, (90 + 60 * noise(cy, 2)) * k, (90 + 60 * noise(cx, 3)) * k]; }
    }
    out[i] = r, out[i + 1] = g, out[i + 2] = l, out[i + 3] = 255;
  }
  return out;
}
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
