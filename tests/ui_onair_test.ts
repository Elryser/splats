import { assertEquals } from "./_assert.ts";
import { corners, countdown, headline, layers } from "../app/ui/js/onair_view.js";

// 1.6: what OBS's screen shows, scene by scene.
const look = { score: true, casters: true, session: true, xp: true, last: true, goal: false, pop: true, place: "tl" };
const show = (over = {}) => ({ kind: "set", onAir: true, scene: "live", look, casters: [{ name: "K" }], card: null, replay: false, ...over });
const on = (d: unknown, o = {}) => Object.entries(layers(d, o)).filter(([, v]) => v).map(([k]) => k).sort();

Deno.test("nothing at all off air, except in the studio's own preview", () => {
  assertEquals(on(show({ onAir: false })), []);
  assertEquals(on(show({ onAir: false }), { preview: true }), ["casters", "score"]);
});

Deno.test("in play: score and casters; between two maps: the full screen; the stat over any of them", () => {
  assertEquals(on(show()), ["casters", "score"]);
  assertEquals(on(show({ scene: "between", card: { value: "71 %" } })), ["card", "full"]);
  assertEquals(on(show({ look: { ...look, score: false }, casters: [] })), []);
  assertEquals(on(show(), { part: "score" }), ["score"]);
});

Deno.test("a slow motion keeps the score even between two maps", () => {
  assertEquals(on(show({ scene: "between", replay: true })), ["casters", "replay", "score"]);
});

Deno.test("alone: the bar, and the match that has just ended", () => {
  assertEquals(on(show({ kind: "solo", casters: [], solo: { pop: { key: "k" } } })), ["bar", "pop"]);
  assertEquals(on(show({ kind: "solo", casters: [], solo: { pop: null }, scene: "pause" })), ["full"]);
  assertEquals(on(show({ kind: "solo", solo: { pop: { key: "k" } }, card: { text: "x" } })), ["bar", "card"]);
});

Deno.test("the corners never meet, whatever the place of the score", () => {
  for (const p of ["tl", "tr", "bl", "br"]) assertEquals([new Set(Object.values(corners(p))).size, corners(p).pop], [3, corners(p).card]);
});

Deno.test("the countdown and the headline", () => {
  const now = Date.parse("2026-12-22T20:00:00Z"), at = (s: number) => new Date(now + s * 1000).toISOString();
  assertEquals([countdown(at(245), now), countdown(at(3723), now), countdown(at(-1), now), countdown(null, now)], ["4:05", "1:02:03", null, null]);
  const t = (a: number, b: number, winner: string | null = null) => headline({ a: { name: "A", score: a }, b: { name: "B", score: b }, winner });
  assertEquals([t(0, 0).key, t(1, 1).key, t(1, 2).key, t(1, 2).vars.team, t(3, 1, "a").key], ["versus", "tied", "leads", "B", "wins"]);
});
