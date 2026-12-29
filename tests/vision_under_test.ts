import { assert_, assertEquals } from "./_assert.ts";
import { drawRail, drawTop, type Look, type Mode, type Place, type Shot } from "./vision_draw.ts";
import { STRIP } from "../app/ui/js/vision/hud.js";
import { RAIL } from "../app/ui/js/vision/rail.js";
import { fitted, Under } from "../app/ui/js/vision/under.js";
import { ruleSeen, Watcher } from "../app/ui/js/vision/watcher.js";

const UP = Array(8).fill("up") as Place[], RANKED: Mode[] = ["tower", "rainmaker", "zones", "clams"], grey = new Uint8ClampedArray(1280 * 720 * 4).fill(180);
/** A few seconds of a match, from its start; what is said of the mode after each picture. */
function start(mode: Mode, shot: Shot, pictures = 12, o: Partial<Look> = {}) {
  const w = new Watcher({}), said: (string | null)[] = [];
  for (let i = 0; i < pictures; i++) {
    const t = i / 4, crop = drawTop(mode, { sec: 299 - Math.floor(t), places: UP, seed: i * 5 + 1, ...o }, shot);
    w.look(50 + t, (a) => (a.y + a.h <= 180 ? crop(a) : grey.slice(0, a.w * a.h * 4)) as Uint8ClampedArray<ArrayBuffer>);
    const f = w.sofar();
    said.push(f && ruleSeen(f));
  }
  return { said, w };
}

Deno.test("the mode: what stays under the clock tells it within three seconds, and no other is ever named", () => {
  const shots: [string, Shot][] = [["as it is", {}], ["one hundredth larger", { z: 0.01 }], ["one hundredth smaller", { z: -0.01 }], ["two dots to the side", { dx: 2 }], ["two dots lower", { dy: 2 }]];
  for (const [name, shot] of shots) for (const mode of RANKED) {
    const { said } = start(mode, shot);
    assertEquals(said.at(-1), mode, `${name}: ${mode}, ${said.join()}`);
    assert_(said.every((r) => r === null || r === mode), `${name}: ${mode}, never another one: ${said.join()}`);
  }
});

Deno.test("a match without anything under the clock has no counters to tell a mode", () => {
  assertEquals(start("turf", {}, 14).said.filter(Boolean), []);
});

Deno.test("the line says how well the game was placed", () => {
  for (const mode of ["tower", "rainmaker"] as Mode[]) for (const shot of [{}, { z: 0.012, dx: 0.6 }, { z: -0.015, dx: -1, dy: 1 }] as Shot[]) {
    const u = new Under();
    for (let i = 0; i < 8; i++) {
      const crop = drawTop(mode, { sec: 280 - i, places: UP, seed: i * 7 + 2 }, shot);
      u.add(i / 4, crop(STRIP), crop(RAIL));
    }
    const d = u.dots(), at = (x: number) => (x - 640) * (1 + d.z) + d.dx, real = (x: number) => (x - 640) * (1 + (shot.z ?? 0)) + (shot.dx ?? 0);
    assert_(d.v > 0.5 && [345, 640, 935].every((x) => Math.abs(at(x) - real(x)) < 0.8), JSON.stringify([mode, shot, d]));
  }
});

Deno.test("the game's place in a window is put right by its line, and left alone when it was", () => {
  // A game of 1000 dots wide at (100, 60) in a window of 1920 x 1080, looked for a little beside.
  const real = { x: 100 / 1920, y: 60 / 1080, w: 1000 / 1920 }, on = (r: { x: number; y: number; w: number }, x: number, y: number) => [r.x * 1920 + (x * r.w * 1920) / 1280, r.y * 1080 + (y * r.w * 1080) / 720];
  for (const [z, dx, dy] of [[0.01, 0.4, 1.5], [-0.012, -1, 0], [0, 2.1, 0]]) {
    // Where it was looked for: what is at (x, y) of the game shows further by that much.
    const was = { w: real.w / (1 + z), x: 0, y: 0 };
    was.x = real.x - ((dx - 640 * z) * was.w) / 1280;
    was.y = real.y - ((dy - 103.5 * z) * was.w) / 720;
    const now = fitted(was, { v: 0.8, z, dx, dy, ends: 90, here: 12 })!;
    for (const [x, y] of [[0, 0], [640, 103], [1280, 720]]) assert_(Math.hypot(...on(now, x, y).map((v, i) => v - on(real, x, y)[i])) < 0.05, JSON.stringify([z, dx, dy, x, y]));
  }
  assertEquals([fitted(real, { v: 0.8, z: 0.001, dx: 0.3, dy: 0, ends: 90, here: 88 }), fitted(real, { v: 0.45, z: 0.02, dx: 0, dy: 0, ends: 90, here: 12 }), fitted(real, null)], [null, null, null]);
  // Black dots in the middle of the line and light ones at its ends agree on a place that is not the right one: the ring at one end is not there. Read on a real match.
  assertEquals([fitted(real, { v: 0.68, z: -0.021, dx: 4.8, dy: -1, ends: -46, here: 29 }), fitted(real, { v: 0.78, z: 0.01, dx: -3.1, dy: 0, ends: 8, here: 92 })], [null, null]);
});

Deno.test("the rings at the two ends say whether the line is where it is said to be", () => {
  for (const mode of ["tower", "rainmaker"] as Mode[]) for (const [shot, moves] of [[{}, false], [{ z: 0.012, dx: 0.6 }, true], [{ z: -0.015, dx: -1, dy: 1 }, true]] as [Shot, boolean][]) {
    const u = new Under();
    for (let i = 0; i < 8; i++) {
      const crop = drawTop(mode, { sec: 280 - i, places: UP, seed: i * 7 + 2 }, shot);
      u.add(i / 4, crop(STRIP), crop(RAIL));
    }
    const { fit } = u.say(), now = fitted({ x: 0, y: 0, w: 1 }, fit);
    assert_(!!fit && fit.ends > 30 && !!now === moves, JSON.stringify([mode, shot, fit, now]));
  }
});

Deno.test("Rainmaker has a goal on each side: what looks like one on a single side of the line says nothing yet", () => {
  const after = (n: number, o: Parameters<typeof drawRail>[1]) => {
    const u = new Under();
    for (let i = 0; i < n; i++) u.add(i / 4, drawTop("tower", { sec: 280 - i, places: UP, seed: i * 7 + 2 }, {})(STRIP), drawRail([100, 100], { seed: i * 7 + 5, ...o }));
    return u.say().mode;
  };
  assertEquals([after(6, { goalsAt: 148 }), after(6, {}), after(6, { goalsAt: 148, only: 1 }), after(20, { goalsAt: 148, only: 1 })], ["rainmaker", "tower", null, "rainmaker"]);
});
