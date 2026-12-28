import { assertEquals } from "./_assert.ts";
import { modeOf, sayings } from "../app/ui/js/views/stream_board.js";

const reader = (state: string, stopped = false) => ({ state, stopped });

Deno.test("what is shown of a stream: nothing of the match while the player is playing, and why there is nothing to see", () => {
  assertEquals(modeOf({ reader: null, quiet: false, cur: null }), "off");
  assertEquals(modeOf({ reader: reader("read"), quiet: false, cur: {} }), "read");
  // It could be their own match: not a word, even with a film.
  assertEquals(modeOf({ reader: reader("read"), quiet: true, cur: {} }), "quiet");
  assertEquals([modeOf({ reader: reader("search"), quiet: false, cur: null }), modeOf({ reader: reader("wait"), quiet: true, cur: null })], ["search", "wait"]);
  // The picture has stopped: that is what the player has to know. A match on the picture stays in sight.
  assertEquals([modeOf({ reader: reader("search", true), quiet: false, cur: null }), modeOf({ reader: reader("read", true), quiet: false, cur: {} })], ["still", "read"]);
});

Deno.test("what happens in the match, the latest first, on the side of each team", () => {
  const list = [{ id: "a", known: 10, weight: 0.9, side: 0 }, { id: "b", known: 30, weight: 0.05, side: 1 }, { id: "c", known: 20, weight: 0.8, side: 1 }, { id: "d", known: 20, weight: 0.9, side: null }];
  const told = (c: { flip: boolean }, all: boolean, most: number) => sayings({ list, ...c }, all, most).map((x) => [x.y.id, x.side]);
  assertEquals(told({ flip: false }, false, 9), [["d", null], ["c", 1], ["a", 0]]);
  // The first team is on the right of the picture.
  assertEquals(told({ flip: true }, false, 2), [["d", null], ["c", 0]]);
  assertEquals(told({ flip: false }, true, 1), [["b", 1]]);
});
