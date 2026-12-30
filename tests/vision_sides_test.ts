// Which side of the strip is which (1.9.7, 1.9.8): it turns when a replay goes to somebody of the other team, and for nothing else.
import { assertEquals } from "./_assert.ts";
import { Tracker } from "../app/ui/js/vision/track.js";

const ONE = [206, 105, 49], TWO = [60, 65, 191];
/** Eight icons: `x` for whoever is down, else the ink that is seen on it. */
const strip = (l: (number[] | "x")[]) => l.map((i) => ({ dead: i === "x" ? 0.4 : -0.6, ink: i === "x" ? [40, 40, 44] : i, tip: 0, top: 0 }));
const match = () => ({ inks: [ONE, TWO], hues: [ONE, TWO], turned: false, turns: 0 }) as { inks: number[][]; hues: number[][]; turned: boolean; turns: number };

Deno.test("the strip turns with the player a replay goes to, and back again", () => {
  const t = new Tracker({ onMatch() {} }), m = match(), a = strip([ONE, "x", ONE, ONE, TWO, TWO, "x", TWO]), b = strip([TWO, TWO, "x", TWO, ONE, "x", ONE, ONE]);
  assertEquals([a, a, b, b, a].map((i) => t.turn(i, m)), [false, false, true, true, false]);
  assertEquals(m.turns, 2);
});
Deno.test("in the flash at the end of a match, or with a team wiped out, one or two odd icons do not turn it (1.9.8)", () => {
  const t = new Tracker({ onMatch() {} }), m = match(), odd = [118, 115, 190];
  // As they were in the overtime of a real match: everything pale or grey but one icon, that could be anybody's.
  for (const l of [strip(["x", odd, "x", "x", "x", "x", "x", "x"]), strip(["x", "x", "x", "x", "x", "x", "x", [193, 193, 117]]), strip(["x", "x", "x", "x", [36, 38, 106], "x", "x", [193, 192, 116]])]) assertEquals(t.turn(l, m), false);
  assertEquals(m.turns, 0);
});
