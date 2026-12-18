import { assert_, assertAlmostEquals, assertEquals } from "./_assert.ts";
import { fitFont, hourAngle, inkPath, inkRadius, vialPath } from "../app/ui/js/ink_clock.js";

const letters = (d: string) => d.replace(/[^A-Za-z]/g, "");
/** The points the path goes to in straight lines (the ink's surface and its sides). */
const lineTo = (d: string) => [...d.matchAll(/L(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map((m) => [Number(m[1]), Number(m[2])]);

Deno.test("ink clock: 0 h at the top, 6 h on the right, 12 h at the bottom", () => {
  assertAlmostEquals(hourAngle(0), -Math.PI / 2);
  assertAlmostEquals(hourAngle(6), 0);
  assertAlmostEquals(hourAngle(12), Math.PI / 2);
});

Deno.test("ink clock: the ink rises from the vial's foot to its top with the win %", () => {
  assertEquals([inkRadius(0, 60, 140), inkRadius(0.5, 60, 140), inkRadius(1, 60, 140)], [60, 100, 140]);
  assertEquals([inkRadius(1.2, 60, 140), inkRadius(-0.1, 60, 140)], [140, 60], "kept inside the vial");
});

Deno.test("ink clock: a vial is one closed shape with a rounded top and foot", () => {
  const d = vialPath(180, 180, 60, 148, hourAngle(23) - 0.1, hourAngle(23) + 0.1, 4);
  assert_(d.startsWith("M") && d.endsWith("Z"), d);
  assertEquals(letters(d), "MLQAQLQAQZ");
});

Deno.test("ink clock: the ink's surface waves within its amplitude, and both phases animate into each other", () => {
  const a0 = hourAngle(19) - 0.08, a1 = hourAngle(19) + 0.08;
  const A = inkPath(180, 180, 63, 110, a0, a1, 3, 2.4, 0), B = inkPath(180, 180, 63, 110, a0, a1, 3, 2.4, Math.PI);
  assertEquals(letters(A), letters(B), "same commands: CSS can move one into the other");
  assert_(A !== B);
  const far = Math.max(...lineTo(A).map(([x, y]) => Math.hypot(x - 180, y - 180)));
  assert_(far <= 110 + 2.4 + 0.02 && far >= 110 + 2.4 * 0.9, `crest at ${far}`);
});

Deno.test("ink clock centre: a long hour shrinks to stay inside the splat", () => {
  assertEquals(fitFont("23\u202fh", 84, 25), 25);
  assertEquals(fitFont("11 PM", 84, 25), 25);
  assert_(fitFont("오후 11시", 84, 25) <= 20, "Korean, with its wide letters");
  assert_(fitFont("下午11時", 84, 25) <= 21);
});
