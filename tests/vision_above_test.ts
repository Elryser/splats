// The stage told from the picture where all of it is seen from above (1.9.6): every plan drawn as such a picture, with a town around it and words over it.
import { assert_ as assert, assertEquals } from "./_assert.ts";
import { dotsOf, H, stageFromAbove, W } from "../app/ui/js/vision/above.js";
import { strokes } from "../app/ui/js/vision/trail.js";

const dir = new URL("../app/ui/plans/", import.meta.url), index = JSON.parse(Deno.readTextFileSync(new URL("index.json", dir)));
const shapesOf = (no: string, rule = "zones") => { const s = index[no].rules[rule].states[0]; return JSON.parse(Deno.readTextFileSync(new URL(`${no}-${rule}${s ? `-${s}` : ""}.json`, dir))); };
const plans = Object.keys(index).map((no) => ({ no: Number(no), dots: dotsOf(shapesOf(no), index[no]) }));

/** A stage as the game would show it: grounds of slightly different greys, walls lighter, roofs and gardens around, grain everywhere. */
function above(no: string, { turn = 0, k = 1, seed = 1, stage = true } = {}) {
  let s = seed * 7919;
  const r = () => (s = (s * 48271) % 2147483647) / 2147483647, px = new Float32Array(W * H * 3).fill(96), box = index[no].box, [cx, cy] = [box[0] + box[2] / 2, box[1] + box[3] / 2], full = k * (turn % 2 ? Math.min(W / box[3], H / box[2]) : Math.min(W / box[2], H / box[3])), c = [1, 0, -1, 0][turn] * full, d = [0, 1, 0, -1][turn] * full;
  const to = ([x, y]: number[]) => [c * (x - cx) - d * (y - cy) + W / 2 + 2, d * (x - cx) + c * (y - cy) + H / 2 + 7];
  const fill = (area: number[][][], col: number[], much = 1) => { for (let y = 0; y < H; y++) { const cuts: number[] = []; for (const a of area) for (let i = 1; i < a.length; i++) { const [p, q] = [a[i - 1], a[i]]; if ((p[1] <= y + 0.5) !== (q[1] <= y + 0.5)) cuts.push(p[0] + ((y + 0.5 - p[1]) / (q[1] - p[1])) * (q[0] - p[0])); } cuts.sort((a, b) => a - b); for (let i = 0; i + 1 < cuts.length; i += 2) for (let x = Math.max(0, Math.round(cuts[i])); x < Math.min(W, cuts[i + 1]); x++) for (let j = 0; j < 3; j++) px[(y * W + x) * 3 + j] += (col[j] - px[(y * W + x) * 3 + j]) * much; } };
  for (let i = 0; i < 26; i++) { const x = r() * W, y = r() * H, w = 20 + r() * 90, h = 16 + r() * 70, a = r() * 0.6, g = 60 + r() * 120; fill([[[x, y], [x + w * Math.cos(a), y + w * Math.sin(a)], [x + w * Math.cos(a) - h * Math.sin(a), y + w * Math.sin(a) + h * Math.cos(a)], [x - h * Math.sin(a), y + h * Math.cos(a)], [x, y]]], [g, g + r() * 40, g - r() * 40]); }
  if (stage) {
    const S = shapesOf(no), line = (l: number[][], g: number) => { for (let i = 1; i < l.length; i++) { const [p, q] = [l[i - 1], l[i]], n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1])); if (n > 300) continue; for (let j = 0; j <= n; j++) { const x = Math.round(p[0] + ((q[0] - p[0]) * j) / n), y = Math.round(p[1] + ((q[1] - p[1]) * j) / n); if (x > 0 && y > 0 && x < W && y < H) px.fill(g, (y * W + x) * 3, (y * W + x) * 3 + 3); } } };
    fill(strokes(S.f).map((l) => l.map(to)), [92, 96, 104]);
    if (S.s) fill(strokes(S.s).map((l) => l.map(to)), [58, 60, 66]);
    // Not every line of a plan shows in the game: one in four is left out.
    for (const l of strokes(S.m)) if (r() > 0.25) line(l.map(to), 168);
  }
  fill([[[180, 150], [460, 150], [460, 200], [180, 200], [180, 150]]], [240, 240, 250], 0.9);
  return Uint8ClampedArray.from({ length: W * H * 4 }, (_, i) => i % 4 === 3 ? 255 : px[Math.floor(i / 4) * 3 + (i % 4)] + (r() - 0.5) * 14);
}

Deno.test("each stage is told among all the others, whatever its size and its way up", async () => {
  for (const [no, turn, k] of [["3", 0, 0.98], ["11", 1, 1.08], ["6", 0, 0.9], ["19", 2, 1.05], ["24", 3, 0.95]] as const) {
    const got = await stageFromAbove(above(no, { turn, k, seed: Number(no) }), plans, "start");
    assertEquals(got?.no, Number(no), `${no}: ${JSON.stringify(got)}`);
  }
});

Deno.test("a town with no stage in it is none of them", async () => {
  for (const seed of [4, 9]) assertEquals(await stageFromAbove(above("3", { seed, stage: false }), plans, "start"), null);
  assert(plans.length >= 25);
});
