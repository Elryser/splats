import { assertEquals } from "./_assert.ts";
import { pauseAlert, pauseLeft, PAUSE_S } from "../app/ui/js/pause_rules.js";

const at = "2026-12-22T21:00:00.000Z", t0 = Date.parse(at);
const alert = (key: string, when = at) => ({ key, at: when, title: "", body: "" });

Deno.test("the break counts down 5 minutes from the alert", () => {
  assertEquals(PAUSE_S, 300);
  assertEquals([pauseLeft(at, t0), pauseLeft(at, t0 + 108_000), pauseLeft(at, t0 + 900_000), pauseLeft(at, t0 - 5000)], [300, 192, 0, 300]);
});

Deno.test("only a losing streak opens it, while its 5 minutes run, and once", () => {
  const streak = alert("stoploss:20261222T200000:streak:4");
  assertEquals(pauseAlert([alert("stoploss:x:ideal"), streak], null, t0 + 60_000), streak);
  assertEquals(pauseAlert([streak], streak.key, t0 + 60_000), null, "already seen");
  assertEquals(pauseAlert([streak], null, t0 + 301_000), null, "over");
  assertEquals(pauseAlert([alert("rotation:x")], null, t0), null);
  assertEquals(pauseAlert([], null, t0), null);
});
