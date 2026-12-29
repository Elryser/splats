// What a match says about both teams once it is over (1.9.8).
import { assertEquals } from "./_assert.ts";
import { teamFinds, teamSays } from "../app/ui/js/views/after_match.js";

Deno.test("both teams have their own advice: what one did well is what the other has to work on", () => {
  const down: [number, number][][] = [[], [], [], [], [[10, 60], [70, 100]], [], [], []], film = { v: 1, len: 180, who: [0, 1, 2, 3, 4, 5, 6, 7], sure: [true, true], down, ready: Array(8).fill([]), counts: null, hold: [[], []], blind: [], ink: [null, null], check: { seen: 2, of: 2, off: 0, covered: 1 } };
  const d = { key: "w-1", outcome: "win", film, norms: {}, players: Array.from({ length: 8 }, (_, ord) => ({ ord, team: ord < 4 ? "us" : "them", name: "", weaponName: "?", role: null, kills: null, deaths: null, specials: null })) };
  const facts = (side: 0 | 1) => teamSays(d, side).map((x) => [x.good, x.fact, x.advice !== null]);
  assertEquals(facts(0).find((x) => String(x[1]).includes("more")), [true, "film.w.more", false]);
  assertEquals(facts(1).find((x) => String(x[1]).includes("less")), [false, "film.w.less", true]);
  // Two things to work on and one that went well, at most.
  assertEquals([facts(0).length <= 3, facts(1).length <= 3], [true, true]);
});

Deno.test("what a team has to work on is not praised as well: one line on each subject", () => {
  let seed = 7, twice = 0;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647, bare = { v: 1, len: 298, who: [0, 1, 2, 3, 4, 5, 6, 7], sure: [true, true], counts: null, hold: [[], []], blind: [], ink: [null, null], check: { seen: 9, of: 9, off: 0, covered: 1 } };
  const players = Array.from({ length: 8 }, (_, ord) => ({ ord, team: ord < 4 ? "us" : "them", name: "", weaponName: "?", role: null, kills: null, deaths: null, specials: null }));
  for (let n = 0; n < 60; n++) {
    const down: [number, number][][] = Array.from({ length: 8 }, () => []), ready: [number, number][][] = Array.from({ length: 8 }, () => []);
    // The first team throws thirteen of its specials alone, and four times two together, each time followed by a fall of the other side.
    for (let i = 0; i < 13; i++) ready[i % 4].push([14 + i * 13, 15 + i * 13 + rnd()]);
    for (let i = 0; i < 4; i++) {
      const at = 190 + i * 24;
      ready[i].push([at - 4, at]), ready[(i + 1) % 4].push([at - 3, at + 0.8]), down[4 + i].push([at + 2 + rnd(), at + 10.5]);
    }
    const d = { key: `w-${n}`, outcome: "win", film: { ...bare, down, ready }, norms: {}, players }, themes = teamFinds(d, 0).map((f) => f.theme);
    if (new Set(themes).size < themes.length) twice++;
  }
  assertEquals(twice, 0);
});
