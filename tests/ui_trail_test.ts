import { assertEquals } from "./_assert.ts";
// deno-lint-ignore no-explicit-any
const { createTrail, windowOf } = await import("../app/ui/js/trail.js") as any;

Deno.test("trail: a match goes back to the page it was opened from, at the same height", () => {
  const tr = createTrail();
  assertEquals(tr.origin(), null);
  assertEquals(tr.moved("#/sessions", "#/match/a", 640, { query: "group=x" }), null);
  assertEquals(tr.origin(), { hash: "#/sessions", y: 640, list: { query: "group=x" } });
  assertEquals(tr.moved("#/match/a", "#/sessions", 90, null), 640);
  assertEquals(tr.origin(), null);
});

Deno.test("trail: from one match to the next, the page to go back to stays the same", () => {
  const tr = createTrail();
  tr.moved("#/xp", "#/match/a", 300, null);
  assertEquals(tr.moved("#/match/b", "#/match/b", 0, null), null);
  assertEquals(tr.origin().hash, "#/xp");
  assertEquals(tr.moved("#/match/b", "#/xp", 0, null), 300);
});

Deno.test("trail: a player opened from a match, one of their matches, then back step by step", () => {
  const tr = createTrail();
  tr.moved("#/history", "#/match/a", 10, { query: "q" });
  tr.moved("#/match/a", "#/player/p", 20, { query: "q" });
  tr.moved("#/player/p", "#/match/b", 30, { items: [] });
  assertEquals(tr.origin(), { hash: "#/player/p", y: 30, list: { items: [] } });
  assertEquals(tr.moved("#/match/b", "#/player/p", 0, null), 30);
  assertEquals(tr.moved("#/player/p", "#/match/a", 0, null), 20);
  assertEquals(tr.origin().list, { query: "q" });
});

Deno.test("trail: the review of a match and back is not a new place to go back to", () => {
  const tr = createTrail();
  tr.moved("#/sessions", "#/match/a", 5, null);
  tr.moved("#/match/a", "#/review/a", 7, null);
  assertEquals(tr.moved("#/review/a", "#/match/a", 0, null), 7);
  assertEquals(tr.origin().hash, "#/sessions");
});

Deno.test("trail: a page of the menu starts afresh; the same page twice is not a step", () => {
  const tr = createTrail();
  tr.moved("#/history", "#/match/a", 10, null);
  tr.moved("#/match/a", "#/analysis", 0, null);
  assertEquals(tr.origin(), null);
  tr.moved("#/analysis/builds", "#/match/a", 10, null);
  tr.moved("#/match/a", "#/match/a", 0, null);
  assertEquals(tr.origin().hash, "#/analysis/builds");
});

Deno.test("windowOf: the neighbours in a list the page already has, in the order of time", () => {
  const l = [3, 1, 5, 2, 4].map((n) => ({ key: `m${n}`, playedAt: `2026-12-0${n}T10:00:00Z`, outcome: "win" }));
  const w = windowOf(l, "m3", 1);
  assertEquals(w.items.map((m: { key: string }) => m.key), ["m2", "m3", "m4"]);
  assertEquals([w.at, w.pos, w.total, w.listed], [1, 3, 5, true]);
  assertEquals(windowOf(l, "zz", 1), null);
  assertEquals(windowOf([], "m1", 1), null);
});
