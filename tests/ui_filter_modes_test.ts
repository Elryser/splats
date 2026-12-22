import { assertEquals } from "./_assert.ts";
import { filterQuery, keepValid, rulesOf, subsOf } from "../app/ui/js/filter_modes.js";

Deno.test("the bar offers what the chosen mode has: Series or Open for Anarchy, the rules of a ranked mode", () => {
  assertEquals(subsOf("anarchy").map((s: { id: string }) => s.id), ["anarchy_series", "anarchy_open"]);
  assertEquals(subsOf("turf").map((s: { id: string }) => s.id), ["turf", "fest"]);
  assertEquals(subsOf("x"), []);
  assertEquals(rulesOf("x"), ["zones", "tower", "rainmaker", "clams"]);
  assertEquals(rulesOf("anarchy"), ["zones", "tower", "rainmaker", "clams"]);
  assertEquals(rulesOf("private"), ["zones", "tower", "rainmaker", "clams", "turf"]);
  assertEquals(rulesOf("turf"), [], "one rule: nothing to choose");
  assertEquals(rulesOf("all"), ["zones", "tower", "rainmaker", "clams"]);
});

Deno.test("a choice the new mode does not have is dropped", () => {
  assertEquals(keepValid({ group: "x", sub: "anarchy_series", rule: "tower" }), { group: "x", sub: null, rule: "tower" });
  assertEquals(keepValid({ group: "turf", sub: "anarchy_open", rule: "tower" }), { group: "turf", sub: null, rule: null });
  assertEquals(keepValid({ group: "anarchy", sub: "anarchy_open", rule: null }), { group: "anarchy", sub: "anarchy_open", rule: null });
  assertEquals(keepValid({ group: "nope", sub: null, rule: null }), { group: "all", sub: null, rule: null });
});

Deno.test("the query names the mode, or the one half of it", () => {
  assertEquals(filterQuery({ group: "x", sub: null, rule: null }), "group=x");
  assertEquals(filterQuery({ group: "anarchy", sub: "anarchy_series", rule: "clams" }), "group=anarchy&modes=anarchy_series&rules=clams");
  assertEquals(filterQuery({ group: "all", sub: null, rule: null }), "");
  assertEquals(filterQuery({ group: "all", sub: null, rule: "zones" }), "rules=zones");
  assertEquals(filterQuery({ group: "x", sub: null, rule: "zones" }, { rule: false }), "group=x", "a page that shows every rule side by side");
});
