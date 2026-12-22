import { assertEquals } from "./_assert.ts";
import { boLength, poolCell, poolPicks } from "../app/ui/js/team_pool.js";

const row = (stageName: string, cells: Record<string, [number, number]>) => ({
  stageName, cells: Object.entries(cells).map(([rule, [wins, losses]]) => ({ rule, wr: { wins, losses, n: wins + losses, rate: null } })),
});

Deno.test("a cell of the pool leans one way from 5 matches and 3 games of difference", () => {
  assertEquals([poolCell({ wins: 5, losses: 1 }), poolCell({ wins: 1, losses: 4 }), poolCell({ wins: 3, losses: 3 }), poolCell({ wins: 3, losses: 0 }), poolCell({ wins: 0, losses: 0 })], ["ask", "avoid", "even", "even", "none"]);
});

Deno.test("what to ask for and what to avoid, one line per map, the clearest first", () => {
  const p = poolPicks({ rules: ["zones", "clams"], rows: [row("Eeltail Alley", { zones: [6, 2], clams: [5, 1] }), row("Scorch Gorge", { zones: [1, 7], clams: [5, 1] }), row("MakoMart", { zones: [2, 2], clams: [0, 0] })] });
  assertEquals(p, {
    ask: [{ stage: "Eeltail Alley", rules: ["zones", "clams"] }, { stage: "Scorch Gorge", rules: ["clams"] }],
    avoid: [{ stage: "Scorch Gorge", rules: ["zones"] }],
  });
});

Deno.test("a best of 7 has 7 squares, played or not; a scrim has only its matches", () => {
  assertEquals([boLength("BO7", 5), boLength("BO3", 2), boLength(null, 9), boLength("BO5", 6)], [7, 3, 9, 6]);
});
