import { assert_, assertEquals } from "./_assert.ts";
import { drawTop, type Mode, type Place, type Shot } from "./vision_draw.ts";
import { ruleSeen, Watcher } from "../app/ui/js/vision/watcher.js";
import { Light } from "../app/ui/js/vision/light.js";
import { STRIP } from "../app/ui/js/vision/hud.js";

const grey = new Uint8ClampedArray(1280 * 720 * 4).fill(180), DOWN: [number, number, number][] = [[1, 6, 14], [6, 9, 18], [4, 20, 27]];
/** Half a minute of a match: three players go down, both counters move. */
function play(mode: Mode, shot: Shot) {
  const w = new Watcher({}), seen: { t: number; down: number[]; n: number[] }[] = [];
  for (let i = 0; i < 32 * 5; i++) {
    const t = i / 5, places = Array.from({ length: 8 }, (_, k) => (DOWN.some(([p, a, b]) => p === k && t >= a && t < b) ? "down" : "up")) as Place[];
    const crop = drawTop(mode, { sec: 299 - Math.floor(t), places, seed: Math.floor(i / 2) * 5 + 1, counts: [100 - Math.floor(t / 2), 88] }, shot);
    w.look(50 + t, (a) => (a.y + a.h <= 180 ? crop(a) : grey.slice(0, a.w * a.h * 4)) as Uint8ClampedArray<ArrayBuffer>);
    if (w.now) seen.push({ t, down: w.now.down.flatMap((d: boolean, k: number) => (d ? [k] : [])), n: w.now.counts });
  }
  return { seen, rule: ruleSeen(w.sofar()) };
}

Deno.test("a pale or a dark video is read as the clear one: who is down, what is left, the mode", () => {
  for (const shot of [{ black: 95, white: 250 }, { black: 60, white: 200 }, { black: 0, white: 150 }]) for (const mode of ["zones", "tower"] as Mode[]) {
    const { seen, rule } = play(mode, shot), at = (t: number) => seen.find((x) => x.t >= t)!, name = JSON.stringify([mode, shot]);
    assertEquals([at(12).down, at(16).down, at(24).down, at(30).down], [[1, 6], [6], [4], []], name);
    assertEquals([at(20).n, at(30).n], [[90, 88], [85, 88]], name);
    assertEquals(rule, mode, name);
  }
});

Deno.test("a clear video is left alone, and the yellow digits of the last seconds say nothing", () => {
  const l = new Light(), strip = (o: Shot, sec: number) => drawTop("zones", { sec, places: Array(8).fill("up") as Place[], late: sec <= 10 }, o)(STRIP);
  for (let i = 0; i < 6; i++) l.see(strip({}, 200 - i), 200 - i);
  const px = strip({}, 190);
  assert_(l.fix(px) === px);
  for (let i = 0; i < 20; i++) l.see(strip({ black: 90 }, 9), 9);
  assert_(l.fix(px) === px);
});
