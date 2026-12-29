// What a match says about both teams once it is over (1.9.8).
import { assertEquals } from "./_assert.ts";
import { teamSays } from "../app/ui/js/views/after_match.js";

Deno.test("both teams have their own advice: what one did well is what the other has to work on", () => {
  const down: [number, number][][] = [[], [], [], [], [[10, 60], [70, 100]], [], [], []], film = { v: 1, len: 180, who: [0, 1, 2, 3, 4, 5, 6, 7], sure: [true, true], down, ready: Array(8).fill([]), counts: null, hold: [[], []], blind: [], ink: [null, null], check: { seen: 2, of: 2, off: 0, covered: 1 } };
  const d = { key: "w-1", outcome: "win", film, norms: {}, players: Array.from({ length: 8 }, (_, ord) => ({ ord, team: ord < 4 ? "us" : "them", name: "", weaponName: "?", role: null, kills: null, deaths: null, specials: null })) };
  const facts = (side: 0 | 1) => teamSays(d, side).map((x) => [x.good, x.fact, x.advice !== null]);
  assertEquals(facts(0).find((x) => String(x[1]).includes("more")), [true, "film.w.more", false]);
  assertEquals(facts(1).find((x) => String(x[1]).includes("less")), [false, "film.w.less", true]);
  // Two things to work on and one that went well, at most.
  assertEquals([facts(0).length <= 3, facts(1).length <= 3], [true, true]);
});
