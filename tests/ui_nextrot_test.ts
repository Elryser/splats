import { assertEquals } from "./_assert.ts";
import { nextRotations } from "../app/ui/js/nextrot.js";

// 1.3.18: the "Next" block beside the mode cards on the home page: the next rotation of the chosen mode (Anarchy:
// Series and Open), never the one being played.
const slot = (mode: string, start: string, rule = "zones") => ({ mode, rule, start, end: start.replace(/T(\d\d)/, (_, h) => `T${String(Number(h) + 2).padStart(2, "0")}`), stages: [] });
const SLOTS = [
  slot("x", "2026-12-15T17:00:00Z"), slot("turf", "2026-12-15T17:00:00Z"), slot("anarchy_series", "2026-12-15T17:00:00Z"),
  slot("anarchy_open", "2026-12-15T17:00:00Z"), slot("challenge", "2026-12-15T17:00:00Z"),
  slot("x", "2026-12-15T19:00:00Z", "clams"), slot("turf", "2026-12-15T19:00:00Z", "turf"), slot("anarchy_series", "2026-12-15T19:00:00Z", "rainmaker"),
  slot("anarchy_open", "2026-12-15T19:00:00Z", "tower"), slot("x", "2026-12-15T21:00:00Z", "rainmaker"),
];
const NOW = Date.parse("2026-12-15T18:10:00Z");

Deno.test("next rotation: the first one after now, for X and Turf", () => {
  assertEquals(nextRotations(SLOTS, "x", NOW).map((s) => [s.mode, s.rule]), [["x", "clams"]]);
  assertEquals(nextRotations(SLOTS, "turf", NOW).map((s) => s.mode), ["turf"]);
});

Deno.test("next rotation: Anarchy gives Series then Open", () => {
  assertEquals(nextRotations(SLOTS, "anarchy", NOW).map((s) => [s.mode, s.rule]), [["anarchy_series", "rainmaker"], ["anarchy_open", "tower"]]);
});

Deno.test("next rotation: none known, or an unknown group: nothing", () => {
  assertEquals(nextRotations(SLOTS, "x", Date.parse("2026-12-15T22:00:00Z")), []);
  assertEquals(nextRotations([], "x", NOW), []);
  assertEquals(nextRotations(SLOTS, "private", NOW), []);
});
