import { assert_, assertEquals } from "./_assert.ts";
import { draw, drawRail, type Place } from "./vision_draw.ts";
import { hasGoal, hasRail, readMarker } from "../app/ui/js/vision/rail.js";
import { readCharge } from "../app/ui/js/vision/charge.js";
import { Tracker } from "../app/ui/js/vision/track.js";
import { prepare } from "../app/ui/js/vision/icons.js";
import { blame, CAUSE, Causes, hasBubble, moreBlame } from "../app/ui/js/vision/cause.js";
import { settle } from "../app/ui/js/vision/settle.js";
import { flip } from "../app/ui/js/vision/coach.js";
import { cleanFilm } from "../app/film/store.ts";
import type { Seat } from "../app/db/repo.ts";

type C = [number, number, number];
const A: C = [204, 85, 32], B: C = [114, 30, 181], UP = Array(8).fill("up") as Place[], swap = <T>(l: T[]) => [...l.slice(4), ...l.slice(0, 4)];

Deno.test("the line: its goals take the place of its ends, and a disc says where the objective is and who has it", () => {
  for (const seed of [2, 9, 31]) {
    assertEquals([hasRail(drawRail([10, 100], { seed, inks: [A, B], goals: true })), hasGoal(drawRail([10, 100], { seed, inks: [A, B], goals: true })), hasRail(drawRail(null, { seed })), hasGoal(drawRail([40, 100], { seed, inks: [A, B] }))], [true, true, false, false]);
    for (const [tower, held] of [[0, undefined], [0.62, 0], [-0.3, 1]] as [number, 0 | 1 | undefined][]) {
      const m = readMarker(drawRail([80, 90], { seed, inks: [A, B], tower, held }), [A, B])!;
      assert_(m && Math.abs(m.at - tower * 100) < 1.5 && m.side === (held ?? null), JSON.stringify([tower, held, m]));
    }
  }
});

Deno.test("the special gauges written above the icons, in the ink of each side", () => {
  const charges = [23, 37, null, 50, 93, 4, 61, 78];
  for (const spacing of [54, 58, 62]) {
    const px = draw({ sec: 100, places: UP, spacing, inks: [A, B], charges, seed: 5 });
    assertEquals(charges.map((_, k) => readCharge(px, k, spacing, k < 4 ? A : B)?.n ?? null), charges, `spacing ${spacing}`);
    // Nothing written, nothing read.
    const bare = draw({ sec: 100, places: UP, spacing, inks: [A, B], seed: 5 });
    assertEquals(charges.map((_, k) => readCharge(bare, k, spacing, k < 4 ? A : B)?.n ?? null), Array(8).fill(null));
  }
});

/** A cast: the camera goes from one side to the other, and each time the two sides change places on the strip. */
function cast() {
  const down: [number, number][][] = [[[20, 28]], [], [[52, 60]], [], [[34, 41]], [[36, 43]], [], [[70, 78]]], other = (t: number) => (t > 25 && t < 47) || (t > 66 && t < 90), tr = new Tracker({}), ins = (l: [number, number][], t: number) => l.some(([a, b]) => t >= a && t < b);
  for (let i = 0; i < 100 * 5; i++) {
    const t = i / 5, places = down.map((l) => (ins(l, t) ? "down" : "up") as Place), turned = other(t), at = Math.min(0.9, t / 100), left = Math.round(100 - at * 100), charges = [Math.min(99, 5 + Math.round(t)), null, null, null, null, 40, null, null], bear = t > 55 && t < 63 ? 1 : undefined;
    tr.add(t, draw({ sec: 300 - Math.ceil(t), places: turned ? swap(places) : places, inks: turned ? [B, A] : [A, B], charges: turned ? swap(charges) : charges, bear: bear === undefined ? undefined : turned ? bear + 4 : bear, spacing: turned ? 54 : 60, seed: i + 1 }),
      drawRail(turned ? [100, left] : [left, 100], { inks: turned ? [B, A] : [A, B], tower: turned ? -at : at, held: turned ? 1 : 0, goals: true, seed: i + 1 }));
  }
  return { raw: tr.end()!, down };
}

Deno.test("a match watched from both sides: each player keeps their place, each side its counter", () => {
  const { raw, down } = cast(), T = (l: number[][]) => l.map(([a, b]) => [a + 300, b + 300]);
  raw.down.forEach((l: number[][], k: number) => {
    assertEquals(l.length, down[k].length, `place ${k}`);
    T(l).forEach(([a, b], i) => assert_(Math.abs(a - down[k][i][0]) < 1 && Math.abs(b - down[k][i][1]) < 1.2, `${k}: ${a}-${b}`));
  });
  assertEquals([raw.kind, raw.counts[0]!.at(-1)![1] <= 12, raw.counts[1]?.at(-1)?.[1] ?? 100], ["rainmaker", true, 100]);
  // The objective always goes towards the same goal, held by the same side; the carrier is the second one of that side.
  assert_(raw.line.every(([t, v]: [number, number]) => Math.abs(v - Math.min(90, t + 300)) < 5), JSON.stringify(raw.line));
  assertEquals([raw.hold[1].length, raw.carry.map(([a, b, k]: number[]) => [Math.round(a + 300), Math.round(b + 300), k])], [0, [[55, 63, 1]]]);
  assert_(raw.charge![0].length > 8 && raw.charge![0].every(([t, n]: [number, number]) => Math.abs(n - Math.min(99, 305 + t)) <= 2) && raw.charge![5].every(([, n]: [number, number]) => n === 40), JSON.stringify(raw.charge));
});

Deno.test("the objective, the carrier and the gauges go with the film, seen from either side", () => {
  const { raw } = cast(), players = Array.from({ length: 8 }, (_, ord) => ({ ord, team: ord < 4 ? "us" : "them", deaths: null, weaponId: "" })), film = settle(raw, { rule: "rainmaker", duration: 100, players }) as NonNullable<ReturnType<typeof cleanFilm>>;
  const kept = cleanFilm(JSON.parse(JSON.stringify(film)), players.map((p) => ({ ord: p.ord, team: p.team === "us" ? "mine" : "other1" })) as unknown as Seat[], 100)!, f = flip(kept);
  assertEquals([kept.carry!.length, kept.line!.length > 10, kept.charge![5].length > 0], [1, true, true]);
  assertEquals([f.carry![0][2], f.line!.at(-1)![1], f.charge![1]], [5, -kept.line!.at(-1)![1], kept.charge![5]]);
  // Out of bounds, or somebody else's: left out.
  const bad = cleanFilm({ ...kept, line: [[5, 300], [6, 20]], carry: [[1, 2, 9], [1, 2, 3]], charge: [1, 2] }, players.map((p) => ({ ord: p.ord, team: "mine" })) as unknown as Seat[], 100)!;
  assertEquals([bad.line, bad.carry, bad.charge], [[[6, 20]], [[1, 2, 3]], undefined]);
});

Deno.test("who put a player down: the weapon drawn in the bubble, against those in front", () => {
  /** A weapon of our own: a few blocks of colour, on nothing. */
  const art = (seed: number) => {
    const n = 64, data = new Uint8ClampedArray(n * n * 4);
    let r = seed * 7919 % 2147483647;
    const rnd = () => (r = r * 48271 % 2147483647) / 2147483647;
    for (let b = 0; b < 7; b++) {
      const x0 = 8 + rnd() * 36, y0 = 8 + rnd() * 36, w = 8 + rnd() * 18, h = 6 + rnd() * 14, c = [rnd() * 255, rnd() * 255, rnd() * 255];
      for (let y = Math.floor(y0); y < Math.min(n, y0 + h); y++) for (let x = Math.floor(x0); x < Math.min(n, x0 + w); x++) data.set([...c, 255], (y * n + x) * 4);
    }
    return { data, width: n, height: n };
  }, arts = [11, 22, 33, 44].map(art), ready = arts.map(prepare);
  /** The bubble: dark, the weapon 90 points wide around its place, and words. */
  const bubble = (k: number | null, seed = 1) => {
    const px = new Uint8ClampedArray(CAUSE.w * CAUSE.h * 4), put = (x: number, y: number, c: number[]) => px.set([...c, 255], (y * CAUSE.w + x) * 4);
    for (let y = 0; y < CAUSE.h; y++) for (let x = 0; x < CAUSE.w; x++) put(x, y, [34 + (x * seed) % 9, 28, 40]);
    if (k !== null) for (let y = 0; y < 90; y++) for (let x = 0; x < 90; x++) {
      const p = (Math.floor(y / 90 * 64) * 64 + Math.floor(x / 90 * 64)) * 4;
      if (arts[k].data[p + 3]) put(43 + x, 11 + y, [...arts[k].data.subarray(p, p + 3)]);
    }
    for (let i = 0; i < 14; i++) for (let y = 96; y < 114; y++) for (let x = 0; x < 3; x++) put(70 + i * 10 + x, y, [250, 250, 250]);
    return px;
  };
  const wall = new Uint8ClampedArray(CAUSE.w * CAUSE.h * 4).fill(200);
  assertEquals([hasBubble(bubble(0)), hasBubble(wall)], [true, false]);
  const c = new Causes();
  for (const [t, k] of [[20.4, 2], [60.3, null], [90.2, 1]] as [number, number | null][]) for (let i = 0; i < 9; i++) c.add(t + i / 5, bubble(k, i + 1));
  for (let t = 100; t < 104; t += 0.2) c.add(t, wall);
  const down: [number, number][][] = [[[20, 28], [60, 68]], [], [], [], [], [[90, 98]], [], []];
  // The second time it was a bomb; the third, the camera was on the other side, and it is one of the first four.
  assertEquals(blame(c.all(), { who: [0, 1, 2, 3, 4, 5, 6, 7], down }, (k) => ready[k % 4]), [[20, 0, 6], [60, 0, null], [90, 5, 1]]);
  // Two of the same weapon in front: nobody can tell.
  assertEquals(blame(c.all().slice(0, 1), { who: [0, 1, 2, 3, 4, 5, 6, 7], down }, (k) => ready[k === 7 ? 2 : k % 4]), [[20, 0, null]]);
});

Deno.test("cast: a match met while its eight icons are not lit yet is followed all the same", () => {
  const got: { down: number[][][] }[] = [], tr = new Tracker({ onMatch: (f) => got.push(f) }), ink: [[number, number, number], [number, number, number]] = [[204, 85, 32], [114, 30, 181]];
  // The first pictures, far from the start of the recording: everybody grey, the way they appear before the match.
  for (let i = 0; i < 260; i++) {
    const t = 700 + i / 5, q = Math.max(0, i / 5 - 2);
    tr.add(t, draw({ sec: q ? Math.floor(300 - q) : 300, places: Array.from({ length: 8 }, (_, k) => (i < 4 || (k === 5 && q >= 20 && q < 28) ? "down" : "up")), inks: ink, counts: [100, 100], seed: (i >> 2) + 1 }), drawRail(null, { seed: 3 }));
  }
  tr.end();
  assertEquals(got[0].down.map((l) => l.filter(([a]) => a > -295).map(([a]) => Math.round(a + 300))), [[], [], [], [], [], [20], [], []]);
});

Deno.test("another recording of the match adds who did it, and never takes a name away", () => {
  const known: [number, number, number | null][] = [[20, 0, 6], [60, 2, null]];
  assertEquals(moreBlame(known, [[20.4, 0, null], [60.3, 2, 5], [90, 5, 1]]), [[20, 0, 6], [60.3, 2, 5], [90, 5, 1]]);
  assertEquals(moreBlame(known, [[20.4, 0, 7]]), null);
  assertEquals(moreBlame(undefined, []), null);
});
