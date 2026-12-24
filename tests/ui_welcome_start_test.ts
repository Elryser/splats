import { assertEquals } from "./_assert.ts";
import { startGroup } from "../app/ui/js/filter_modes.js";
import { doorsOf, playedModes } from "../app/ui/js/welcomeflow.js";

Deno.test("the pages open on the mode the player plays, Match X for who plays it", () => {
  assertEquals(startGroup({ x: 50, anarchy: 50, turf: 50, private: 0 }), "x");
  assertEquals(startGroup({ x: 0, anarchy: 0, turf: 30, private: 0 }), "turf");
  assertEquals(startGroup({ x: 0, anarchy: 50, turf: 30, private: 10 }), "anarchy");
  assertEquals(startGroup({ x: 0, anarchy: 0, turf: 0, private: 12 }), "private");
  // Two tries in Match X do not make an X player; one match in ten does.
  assertEquals([startGroup({ x: 2, anarchy: 100, turf: 0, private: 0 }), startGroup({ x: 10, anarchy: 80, turf: 0, private: 0 })], ["anarchy", "x"]);
  assertEquals([startGroup(null), startGroup({ x: 0, anarchy: 0, turf: 0, private: 0 })], ["x", "x"]);
});

Deno.test("three places to start from, none of them empty", () => {
  assertEquals(doorsOf(null), ["rotations", "achievements", "settings"]);
  assertEquals(doorsOf({ x: 0, anarchy: 0, turf: 30, private: 0 }), ["maps", "sessions", "achievements"]);
  assertEquals(doorsOf({ x: 50, anarchy: 50, turf: 0, private: 0 }), ["xp", "maps", "analysis"]);
  assertEquals(doorsOf({ x: 50, anarchy: 0, turf: 0, private: 40 }), ["xp", "team", "maps"]);
  assertEquals(doorsOf({ x: 0, anarchy: 0, turf: 0, private: 40 }), ["team", "maps", "sessions"]);
  assertEquals(playedModes({ x: 3, anarchy: 0, turf: 9, private: 0 }), ["turf", "x"]);
});
