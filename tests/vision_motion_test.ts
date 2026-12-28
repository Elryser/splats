import { assertEquals } from "./_assert.ts";
import { Motion } from "../app/ui/js/vision/motion.js";

/** A small picture where one dot tells the time. */
const picture = (dot: number) => {
  const d = new Uint8ClampedArray(64 * 36 * 4).fill(90);
  d[400] = dot;
  return d;
};

Deno.test("a stream whose picture has stopped is told: the same one again and again, or none any more", () => {
  const m = new Motion(0);
  // The game is on: one dot is enough, whatever the rest.
  for (let s = 1; s <= 30; s++) m.see(s, picture(s % 7));
  assertEquals(m.stopped(30), false);
  // The window is covered: the browser gives the last picture for ever.
  for (let s = 31; s <= 37; s++) m.see(s, picture(2));
  assertEquals(m.stopped(37), false);
  for (let s = 38; s <= 45; s++) m.see(s, picture(2));
  assertEquals(m.stopped(45), true);
  // It comes back at the first new one.
  m.see(46, picture(3));
  assertEquals(m.stopped(46), false);
  // No picture at all, which is another way for a covered window to stop.
  assertEquals([m.stopped(50), m.stopped(60)], [false, true]);
});

Deno.test("a stream that has just been chosen has time to begin", () => {
  const m = new Motion(100);
  assertEquals([m.stopped(104), m.stopped(110)], [false, true]);
});
