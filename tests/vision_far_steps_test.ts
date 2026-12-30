import { assert_ as assert, assertEquals } from "./_assert.ts";
import { FarSteps } from "../app/ui/js/vision/far_steps.js";
import { type Step, Steps } from "../app/ui/js/vision/steps.js";
import { picture, type Pose } from "./place_draw.ts";

const DEG = Math.PI / 180, FPS = 14, WALK: Pose[] = Array.from({ length: 9 }, (_, i) => ({ x: i * 0.4, y: i * 0.05, look: i * 3 * DEG, tilt: 12 * DEG })), px = WALK.map((p) => picture(p));

Deno.test("the way of a player is the same worked out next to the page, and comes in order (1.9.8)", async () => {
  const near = new Steps(), want = px.map((p, i) => near.next(i / FPS, p.slice())), far = new FarSteps(), got: (Step | null)[] = [], said: string[] = [];
  for (const [i, p] of px.entries()) {
    // One worked on and one that waits: a picture that comes meanwhile is let go.
    while (!far.free) await new Promise((ok) => setTimeout(ok, 1));
    far.next(i / FPS, p.slice()).then((s) => (got.push(s), said.push(`step ${i}`)));
    if (i === 4) far.after(() => said.push("hidden"));
  }
  await far.after(() => {});
  assertEquals(got.length, px.length);
  got.forEach((s, i) => assertEquals(s && { ...s, ways: s.ways && [...s.ways] }, want[i] && { ...want[i], ways: want[i]!.ways && [...want[i]!.ways!] }, `picture ${i}`));
  assertEquals(said.slice(4, 7), ["step 4", "hidden", "step 5"]);
  assert(far.cost > 0, "how long one takes is known");
  // Never more than a part of what the PC can do: after one that took long, the next one waits.
  far.cost = 90;
  far.next(1, px[0].slice());
  assert(!far.free && far.asked.length < 2);
  await far.after(() => {});
  assert(!far.free);
  await new Promise((ok) => setTimeout(ok, 130));
  assert(far.free);
  // The first ones take longer than all the others: that is soon forgotten.
  far.cost = 1000;
  far.due = 0;
  for (let i = 0; i < 10; i++) await far.next(2 + i / FPS, px[i % 9].slice());
  assert(far.cost < 250, `${far.cost}`);
  far.due = 0;
  // Nothing links what comes after a cut to what was before.
  far.cut();
  assertEquals(await far.next(9, px[0].slice()), null);
  far.end();
});
Deno.test("where there is no worker, or once it has stopped, the page works it out itself, as long as it is quick enough", async () => {
  const none = new FarSteps(() => { throw new Error("no worker here"); });
  assert(none.free);
  assertEquals(await none.next(0, px[0].slice()), null);
  assert((await none.next(1 / FPS, px[1].slice()))!.sure > 0.3);
  none.cost = 200;
  assert(none.tired && !none.free, "too slow for this page: it has the match to read");
  none.fresh();
  assert(none.free, "another match, another try");
  const w = { onerror: (_: unknown) => {}, postMessage() {}, terminate() {} }, lost = new FarSteps(() => w as never), p = lost.next(0, px[0].slice());
  w.onerror({ preventDefault() {} });
  assertEquals(await p, null);
  assertEquals(await lost.next(1, px[0].slice()), null);
  assert((await lost.next(1 + 1 / FPS, px[1].slice()))!.sure > 0.3);
});
