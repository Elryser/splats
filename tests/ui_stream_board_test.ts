import { assertEquals } from "./_assert.ts";
import { modeOf, sayings } from "../app/ui/js/views/stream_board.js";

const reader = (state: string, stopped = false) => ({ state, stopped });

Deno.test("what is shown of a stream: its match all the time, whatever the player does meanwhile, and why there is nothing to see", () => {
  assertEquals(modeOf({ reader: null, cur: null }), "off");
  assertEquals(modeOf({ reader: reader("read"), cur: {} }), "read");
  // They are playing, or streaming: a stream is there to be seen (1.9.8).
  assertEquals(modeOf({ reader: reader("read"), quiet: true, cur: {} }), "read");
  assertEquals([modeOf({ reader: reader("search"), cur: null }), modeOf({ reader: reader("wait"), cur: null })], ["search", "wait"]);
  // The picture has stopped: that is what the player has to know. A match on the picture stays in sight.
  assertEquals([modeOf({ reader: reader("search", true), cur: null }), modeOf({ reader: reader("read", true), cur: {} })], ["still", "read"]);
});

Deno.test("what happens in the match, the latest first, on the side of each team", () => {
  const list = [{ id: "a", known: 10, weight: 0.9, side: 0 }, { id: "b", known: 30, weight: 0.05, side: 1 }, { id: "c", known: 20, weight: 0.8, side: 1 }, { id: "d", known: 20, weight: 0.9, side: null }];
  const told = (c: { flip: boolean }, all: boolean, most: number) => sayings({ list, ...c }, all, most).map((x) => [x.y.id, x.side]);
  assertEquals(told({ flip: false }, false, 9), [["d", null], ["c", 1], ["a", 0]]);
  // The first team is on the right of the picture.
  assertEquals(told({ flip: true }, false, 2), [["d", null], ["c", 0]]);
  assertEquals(told({ flip: false }, true, 1), [["b", 1]]);
});
