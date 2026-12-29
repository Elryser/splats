// What a team should do now (1.9.8), from who stands, who is ready, whose the objective is and what is left: one thing at a time, the most pressing first.
import { assertEquals } from "./_assert.ts";
import { Orders, orderNow } from "../app/ui/js/vision/orders.js";

type Film = Parameters<typeof orderNow>[0];
const film = (o: { down?: Record<number, [number, number][]>; ready?: Record<number, [number, number][]>; hold?: [number, number][][]; counts?: [number, number][][]; len?: number } = {}) => ({
  len: o.len ?? 100, who: [0, 1, 2, 3, 4, 5, 6, 7], down: Array.from({ length: 8 }, (_, k) => o.down?.[k] ?? []), ready: Array.from({ length: 8 }, (_, k) => o.ready?.[k] ?? []), hold: o.hold ?? [[], []], counts: o.counts ?? null, blind: [],
}) as unknown as Film;
const say = (f: Film, side: 0 | 1, s = 100, rule = "zones", total = 300) => { const x = orderNow(f, side, s, { rule, total }); return [x.say, x.act, x.v] as const; };

Deno.test("more of us than of them: the objective, before the first of them is back", () => {
  const f = film({ down: { 4: [[97, 100]], 5: [[98, 100]] } });
  assertEquals(say(f, 0), ["more", "take.zones", { us: 4, them: 2, sec: 5 }]);
  assertEquals(say(f, 1), ["less", "back", { us: 2, them: 4, sec: 5, who: 4 }]);
  // Theirs already: further, not on it.
  assertEquals(say(film({ down: { 4: [[97, 100]], 5: [[98, 100]] }, hold: [[[90, 100]], []] }), 0)[1], "push.zones");
  const all = film({ down: { 4: [[97, 100]], 5: [[98, 100]], 6: [[98, 100]], 7: [[99, 100]] } });
  assertEquals([say(all, 0)[0], say(all, 0, 100, "tower")[1]], ["none", "take.tower"]);
  // They come back in a second: it is not an advantage any more.
  assertEquals(say(film({ down: { 4: [[92.4, 100]] } }), 0)[0], "even");
});

Deno.test("one fewer: they wait for the one who comes back", () => {
  assertEquals(say(film({ down: { 2: [[96, 100]] } }), 0), ["less", "wait", { us: 3, them: 4, sec: 4, who: 2 }]);
});

Deno.test("as many on both sides: the specials, then whose the objective is, then the ink", () => {
  const ready: [number, number][] = [[90, 100]];
  assertEquals(say(film({ ready: { 0: ready, 3: ready } }), 0), ["ready", "together", { who: [0, 3] }]);
  assertEquals(say(film({ ready: { 5: ready, 6: ready, 7: ready } }), 0), ["theirs", "spread", { n: 3 }]);
  assertEquals([say(film({ hold: [[], [[80, 100]]] }), 0)[1], say(film({ hold: [[], [[80, 100]]] }), 1)[1]], ["retake", "hold"]);
  assertEquals(say(film(), 0), ["even", "ink", {}]);
});

Deno.test("the last seconds: everybody on it for those behind, stay alive for those ahead", () => {
  const f = film({ len: 280, counts: [[[0, 100], [200, 40]], [[0, 100], [200, 62]]] });
  assertEquals([say(f, 0, 280), say(f, 1, 280)], [["end", "clock", { sec: 20 }], ["end", "all", { sec: 20 }]]);
  // A Turf War has no counter: nobody knows who is ahead.
  assertEquals(say(film({ len: 170 }), 0, 170, "turf", 180)[1], "ink");
});

Deno.test("a line stays long enough to be read, unless something more pressing happens", () => {
  const o = new Orders(), even = film(), more = film({ len: 104, down: { 4: [[101, 104]], 5: [[102, 104]] } }), one = film({ len: 105, down: { 4: [[103, 105]] } });
  assertEquals(o.next(even, 0, 100, { rule: "zones", total: 300 }).say, "even");
  // One down for them: said at once, the board right above already shows it.
  const n = new Orders();
  assertEquals([n.next(one, 0, 102.5, { rule: "zones", total: 300 }).say, n.next(one, 0, 103.2, { rule: "zones", total: 300 }).say], ["even", "more"]);
  // Level again a moment later: the line had not been read yet.
  const back = film({ len: 108, down: { 4: [[103, 104]] } });
  assertEquals([n.next(back, 0, 104.6, { rule: "zones", total: 300 }).say, n.next(back, 0, 106.5, { rule: "zones", total: 300 }).say], ["more", "even"]);
  const p = new Orders();
  p.next(even, 0, 100, { rule: "zones", total: 300 });
  assertEquals(p.next(more, 0, 102.5, { rule: "zones", total: 300 }).say, "more", "two down: at once");
  // The seconds go on in a line that stays.
  assertEquals([p.next(more, 0, 103, { rule: "zones", total: 300 }).v.sec, p.next(more, 0, 104, { rule: "zones", total: 300 }).v.sec], [6, 5]);
});
