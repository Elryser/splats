import { assertEquals } from "./_assert.ts";
import { crossed, holds, teamsOf } from "../app/ui/js/vision/teams.js";

const id = (n: number) => btoa(`Weapon-${n}`), A = [50, 80, 2010, 60].map(id), B = [40, 4010, 7010, 0].map(id);

Deno.test("which team is on the left of the next match: the weapons tell, even when one was not read or was changed", () => {
  const last = teamsOf([...A, ...B]);
  assertEquals(last, [A, B]);
  assertEquals([crossed([...A, ...B], last), crossed([...B, ...A], last)], [false, true]);
  assertEquals(crossed([B[0], null, id(5000), B[3], A[0], A[1], null, id(200)], last), true);
  // Nobody known: they stay where they are.
  assertEquals([crossed([...B, ...A], null), crossed(Array(8).fill(null), last), crossed([...B, ...A], teamsOf(null)), crossed([...B, ...A], teamsOf([]))], [false, false, false, false]);
});

Deno.test("the one of the eight who holds a weapon, whatever its kit", () => {
  const eight = [...A, ...B];
  assertEquals([holds(eight, id(50)), holds(eight, id(51)), holds(eight, id(4012)), holds(eight, id(3000)), holds(eight, null)], [0, 0, 5, null, null]);
  // Two on the same side: nothing says which.
  assertEquals([holds([A[0], A[0], ...eight.slice(2)], A[0]), holds([...B.slice(0, 3), A[0], A[0], A[1], A[2], A[3]], A[0])], [null, 3]);
});
