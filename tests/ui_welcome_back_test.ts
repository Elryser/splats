import { assertEquals } from "./_assert.ts";
import { stepTrail } from "../app/ui/js/welcomeflow.js";

// 1.3.16: a way back on the welcome and login screens (adding an account used to leave no way out but quitting).
// Steps: -1 landing, 0 language, 1 consent, 2 login, 3 first sync.

Deno.test("first setup: back walks the steps the person saw, and stops at the landing", () => {
  const tr = stepTrail(() => false);
  tr.forward(-1, 0);
  tr.forward(0, 1);
  tr.forward(1, 2);
  assertEquals(tr.canBack(2), true);
  assertEquals([tr.back(), tr.back(), tr.back()], [1, 0, -1]);
  assertEquals([tr.canBack(-1), tr.back()], [false, null]);
});

Deno.test("consent already given: back from the login goes to the language, not to the consent", () => {
  const tr = stepTrail(() => false);
  tr.forward(-1, 0);
  tr.forward(0, 2);
  assertEquals(tr.back(), 0);
});

Deno.test("adding an account (already logged in): back leaves to the app, from the first screen shown", () => {
  const tr = stepTrail(() => true);
  assertEquals([tr.canBack(2), tr.back()], [true, "leave"]);
  const tr2 = stepTrail(() => true);
  tr2.forward(1, 2);
  assertEquals([tr2.back(), tr2.back()], [1, "leave"]);
  // The reconnect link opens the landing: logged in, so it can leave too.
  assertEquals(stepTrail(() => true).canBack(-1), true);
});

Deno.test("no way back during the first sync, and declining starts over from the landing", () => {
  const tr = stepTrail(() => true);
  tr.forward(1, 2);
  tr.forward(2, 3);
  assertEquals(tr.canBack(3), false);
  const tr2 = stepTrail(() => false);
  tr2.forward(-1, 0);
  tr2.forward(0, 1);
  tr2.forward(1, -1);
  assertEquals([tr2.canBack(-1), tr2.back()], [false, null]);
});
