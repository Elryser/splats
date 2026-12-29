import { assert_, assertEquals } from "./_assert.ts";
import { HOLE, Speed } from "../app/ui/js/vision/speed.js";

/** Reads `len` seconds on a PC that follows up to `most` times the speed: over it, the pictures come late. */
function read(len: number, most: (t: number) => number) {
  const s = new Speed(), rates: number[] = [];
  let t = 0, holes = 0, looks = 0, worst = 0;
  while (t < len) {
    looks++;
    const gap = s.rate <= most(t) ? 0.25 : 0.25 + (s.rate - most(t)) * 0.4;
    rates.push(s.rate);
    if (s.came(gap)) {
      t += gap;
      worst = Math.max(worst, gap);
    } else {
      holes++;
      t += 0.24;
    }
  }
  return { holes, looks, worst, rates };
}

Deno.test("a recording is read as fast as the PC follows, and no hole is left", () => {
  // A PC that follows six times the speed: found within a few tries, kept after.
  const slow = read(320, () => 6);
  assert_(slow.worst <= HOLE, "nothing further apart than that is kept");
  assert_(slow.holes < 40, `${slow.holes} times gone back`);
  const later = slow.rates.slice(slow.rates.length / 3);
  assert_(later.reduce((a, b) => a + b, 0) / later.length > 3.5, "it does not crawl");
  // One that follows everything reaches the highest speed.
  const fast = read(320, () => 99);
  assertEquals([fast.holes, fast.rates.at(-1)], [0, 16]);
  // One hiccup is not its limit.
  const once = read(320, (t) => (t > 60 && t < 61 ? 1 : 99));
  assertEquals(once.rates.at(-1), 16);
  // Slower than the slowest: picture by picture, to the end.
  assert_(read(60, () => 0.5).worst <= HOLE);
});
