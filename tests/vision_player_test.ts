// One player followed over several films (1.9.5): what they do, in counts that add up, next to somebody else's.
import { assert_, assertEquals } from "./_assert.ts";
import { addCounts, gaps, playerCounts, rates } from "../app/ui/js/vision/player.js";
import type { Film, Span } from "../app/ui/js/vision/facts.js";

const none = (): Span[][] => Array.from({ length: 8 }, () => []);
const film = (o: Partial<Film>): Film => ({ v: 1, len: 300, who: [0, 1, 2, 3, 4, 5, 6, 7], sure: [true, true], down: none(), ready: none(), counts: null, hold: [[], []], blind: [], ink: [null, null], check: { seen: 0, of: 0, off: 0, covered: 1 }, ...o });

Deno.test("one player in one film: falls, specials, lives, what they open and what it costs them", () => {
  const down = none(), ready = none();
  down[2] = [[50, 58], [120, 128]]; // theirs is place 2
  down[1] = [[52, 60]];
  down[5] = [[49, 57], [200, 208]];
  down[6] = [[118, 126]];
  ready[2] = [[80, 90], [110, 120.2], [250, 300]];
  const c = playerCounts(film({ down, ready }), 2, { gauge: [], kills: [[49.2, 5], [118.2, 6], [200.1, 5]] })!;
  assertEquals([c.sec, c.gone, c.deaths, c.first, c.group, c.traded], [300, 16, 2, 1, 1, 2]);
  assertEquals([c.specials, c.lost, c.held, c.heldN], [2, 1, 10, 1]); // the one still there at the end was not used
  assertEquals([c.eyes, c.kills, c.paid, c.opens, c.opened], [300, 3, 2, 3, 3]);
  // The same from the other side of the strip, without their eyes.
  const t = playerCounts(film({ down, ready }), 5)!;
  assertEquals([t.deaths, t.eyes, t.kills], [2, 0, 0]);
  assertEquals(playerCounts(film({ who: [0, 1, null, 3, 4, 5, 6, 7] }), 2), null);
});

Deno.test("what was not seen is not counted as time played", () => {
  assertEquals(playerCounts(film({ blind: [[0, 100]] }), 0)!.sec, 200);
});

Deno.test("rates over several films, silent under a few cases", () => {
  const one = playerCounts(film({ down: [[[10, 18], [40, 48], [90, 98]], [], [], [], [], [], [], []] }), 0)!, all = addCounts([one, one]), r = rates(all);
  assertEquals([r.deaths, r.life], [3, Math.round((600 - 48) / 8)]);
  assertEquals([r.kills, r.traded, r.held], [null, 0, null]);
  assertEquals(rates(one).traded, null); // three deaths say nothing of a habit
});

Deno.test("the widest gaps come first, and small ones are left out", () => {
  const him = { deaths: 3, kills: 9, specials: 3.1, life: 40, held: 4, lost: 0.05, first: 0.2, traded: 0.6, out: 0.3, paid: 0.1, opens: null }, you = { deaths: 7, kills: 8.8, specials: 3, life: 24, held: 11, lost: 0.3, first: 0.22, traded: 0.55, out: 0.32, paid: 0.4, opens: 0.2 };
  const g = gaps(him, you);
  assertEquals(g.map((x) => x.id).slice(0, 3).sort(), ["deaths", "lost", "paid"].sort());
  assert_(!g.some((x) => ["kills", "specials", "first", "traded", "out", "opens"].includes(x.id)));
  assertEquals(g.find((x) => x.id === "deaths"), { id: "deaths", a: 3, b: 7, up: false, best: 0 });
  // Whom to look at: the one who loses fewer specials; how long one is kept says nothing of itself.
  assertEquals(gaps(you, him).find((x) => x.id === "lost")!.best, 1);
  assertEquals(g.find((x) => x.id === "held")!.best, null);
});
